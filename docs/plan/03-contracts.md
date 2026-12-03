# Contracts

The platform writes two small contracts and uses Bloxchain's official account template for everything else. Bloxchain's core is audited, but the template itself isn't ([integrations/bloxchain.md](./integrations/bloxchain.md#status)):

| Contract               | What it does                                                                                                                   | Ours?                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| Bloxchain BasicAccount | Each Agent's Receiving Address on each chain. Holds the funds, accepts calls signed by the Signer and submitted by the Relayer | No, the official template |
| **Factory**            | Deploys a BasicAccount clone at the Agent's address, with the platform's fixed settings                                        | Yes                       |
| **Operator**           | Carries out a Withdrawal the Signer approved, pulling from the Receiving Address through a standing allowance                  | Yes                       |

Both of ours are deployed through CreateX with the same deployer and salt, so each has the same address on every chain. Both are immutable: no owner, no admin, no upgrade path. Foundry, Solidity 0.8.35 to match Bloxchain.

## The factory

Bloxchain's official BasicFactory only deploys when the caller is the future owner, and the owner pays about 16.2M gas. Our factory lets the Relayer deploy and pay instead ([ADR-0001](../adr/0001-receiving-addresses-are-bloxchain-accounts.md)).

- **`deploy(signer, agentIndex)`** makes an EIP-1167 clone of the official BasicAccount template (`0xcD82b509a099B69e612eBC8c20bBe9f900b17402`) with CREATE2, and initializes it in the same transaction:

  | Setting     | Value                                                                         |
  | ----------- | ----------------------------------------------------------------------------- |
  | Owner       | The Signer's wallet                                                           |
  | Broadcaster | The Relayer's key, fixed in the factory                                       |
  | Recovery    | The Signer's wallet. There's no separate backup for the hackathon             |
  | Time lock   | 1 day, BasicAccount's minimum. It only affects paths the platform doesn't use |

- **Salt:** `keccak256(signer, agentIndex)`. Every other setting is fixed in the factory, so anyone may call `deploy` and the result at that address is always the same account. Nobody can front-run a deploy with different roles.
- **`predict(signer, agentIndex)`** returns the address. The platform computes it offline at Agent creation.
- **Gas:** the deploy is about 16.2M gas. It must be sent as a direct transaction from the Relayer's EOA, under the 2^24 per-transaction cap where that applies. Arbitrum and Monad need a 25M limit, and Robinhood probably does too. On Base and Arc the official deploy already sits at the cap, so our factory's overhead must be measured in the first spike.

## Setting up an account on a chain

A fresh BasicAccount registers ERC-20 `transfer` but lets no role use it, and has no allowlisted contracts. Setup is three meta-transactions, each signed by the Signer as EIP-712 typed data on that chain and submitted by the Relayer as Broadcaster:

| #   | Bloxchain call                      | What it does                                                                                            |
| --- | ----------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1   | `guardConfigBatchRequestAndApprove` | `REGISTER_FUNCTION approve(address,uint256)`, then `ADD_TARGET_TO_WHITELIST` for the chain's stablecoin |
| 2   | `roleConfigBatchRequestAndApprove`  | `ADD_FUNCTION_TO_ROLE` on `OWNER_ROLE` for `approve`, with the one-signature action                     |
| 3   | `requestAndApproveExecution`        | `stablecoin.approve(Operator, type(uint256).max)`                                                       |

Bloxchain builds the digest onchain, so the account must be deployed before the Signer signs. The Relayer deploys first, which takes seconds. Grants on Bloxchain's built-in operations are permanent, and that's fine here: the Signer only grants itself.

## The Operator contract

The Operator contract runs Withdrawals. Withdrawal is its first operation type. A new feature ships as a new Operator version, and each Agent opts in with a new allowance on each chain.

### What the Signer signs

EIP-712 typed data, domain `{ name: "Herald Operator", version: "1", verifyingContract: Operator }`, deliberately **without `chainId`**:

```
Withdrawal(address account, uint256 nonce, uint256 deadline, uint256 destinationChainId, address destinationToken, address recipient, Transfer[] transfers)
Transfer(uint256 chainId, uint8 kind, address token, uint256 maxAmount, uint256 minPrice)
```

- `kind` is `BRIDGE`, `TRANSFER` or `SWAP`.
- `minPrice` is the minimum output per unit of input, used by `SWAP`. The bridged amount isn't known exactly in advance, so the Approval fixes a price, not an output amount.
- `deadline` is 30 minutes after the Relayer builds the Withdrawal.

### What `run(withdrawal, index, route, signature)` checks

Anyone may call it. In practice the Relayer does.

1. `ecrecover` of the signature equals `IBlox(account).owner()`.
2. `block.timestamp <= deadline`, and `transfers[index].chainId == block.chainid`.
3. The pair (Withdrawal hash, index) hasn't run on this chain before. Then it's marked as run.
4. The amount pulled is at most `maxAmount` and at most the account's balance.
5. Then, by kind:

| Kind       | What it does                                                                                                                   | What it checks                                                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TRANSFER` | Pulls the stablecoin and sends it to `recipient`                                                                               | Nothing else: the recipient comes from the signed Withdrawal                                                                                                        |
| `SWAP`     | Pulls the stablecoin into the Universal Router and calls the Trading API calldata unchanged (`swapSource: UNIVERSAL_ROUTER`)   | The target is the pinned Universal Router. The recipient's balance of `destinationToken` rose by at least `amountIn × minPrice`, or the whole call reverts          |
| `BRIDGE`   | Pulls the stablecoin, approves the pinned bridge contract for that amount, and calls the Trading API bridge calldata unchanged | The target is the pinned bridge contract. The decoded deposit sends to **the same account address** on `destinationChainId`, and its refund address is that account |

6. Any input left in the Operator contract goes back to the account in the same transaction. The Operator contract never holds funds between calls.

### Pinned targets

The Universal Router and bridge (Across SpokePool) addresses differ per chain. The Operator contract keeps a table keyed by chain ID in its bytecode, so it still deploys to the same address everywhere. A route that targets anything else is refused. The exact bridge target and deposit format that the Trading API returns get pinned during the first spike.

## Security rules

- **The Relayer can't move funds.** It holds the Broadcaster role, which only submits what the Signer signed. Without an Approval, the Operator contract pulls nothing.
- **No replay.** Each Transfer runs once, only on the chain it names, and only before the deadline. Bloxchain meta-transactions carry a per-signer nonce, the chain ID and the account address.
- **Bridges go to the Agent itself.** A bridge can only deliver to the same Receiving Address on the destination chain. If it fails or is late, the funds still belong to the Agent.
- **Swaps are checked by result.** The Uniswap calldata is passed through unchanged, as the API terms require. The minimum-output check and the pinned target make a bad route revert, not pay someone else.
- **Bloxchain can't check arguments.** Its rules cover which contract and which function, not recipient or amount. That's why the stablecoin allowance goes only to the Operator contract, and why the Signer never grants `transfer` to any other role.
- **Known risk:** the factory, the Operator contract and Bloxchain's BasicAccount are unaudited. A bug in the Operator contract would expose every allowance given to it. The mainnet demo uses $5 or less.
- **Known limit:** the Relayer's Broadcaster key is fixed in each deployed account. Rotating it needs a transaction from each Signer, because Bloxchain only lets the owner propose a new Broadcaster onchain.
