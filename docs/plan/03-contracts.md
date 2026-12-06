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

- **Salt:** `keccak256(abi.encode(signer, agentIndex))`. Every other setting is fixed in the factory, so anyone may call `deploy` and the result at that address is always the same account. Nobody can front-run a deploy with different roles. A second deploy at the same address reverts `AlreadyDeployed(receivingAddress)` before cloning, so a Relayer that loses a race pays a few thousand gas, not the whole limit.
- **`predict(signer, agentIndex)`** returns the address. The platform computes it offline at Agent creation.
- **No event forwarder.** The clone is initialized with event forwarder `address(0)`, so it doesn't call back into the factory. The factory emits `ReceivingAddressDeployed(signer, agentIndex, receivingAddress)`.
- **Gas:** the deploy uses 16,090,111 gas, measured on Base Sepolia. That's 687,105 under the 2^24 per-transaction cap of 16,777,216, so the fallback in the risk table isn't needed on Base. Send it as a direct transaction from the Relayer's EOA with a gas limit of exactly 2^24, not an estimate. A Foundry test runs the deploy with the cap minus the intrinsic gas and passes. Arbitrum and Monad send it with a 25M limit and Robinhood with 30M, from `deployGas` in `@hrld/core/environments`. Monad charges for the whole limit.

### Deployment

The factory is `contracts/src/ReceivingAddressFactory.sol`. `contracts/script/DeployFactory.s.sol` deploys it through CreateX (`0xba5Ed099633D3B313e4D5F7bdc1305d3c28ba5Ed`) with `deployCreate2` and the salt `0x000000000000000000000000000000000000000000686572616c642d72637631`. The salt's first 20 bytes and its 21st byte are zero, so CreateX adds neither the sender nor the chain ID. The address depends only on the salt and the init code ([ADR-0009](../adr/0009-factory-address-is-chain-independent.md)), and anyone can deploy the same factory on a new chain. The init code includes the Relayer's address, and the compiler settings in `foundry.toml` leave out the metadata hash, so recompiling doesn't move it.

The factory is `0x2369d1384bb96C4955b8C9A79AcE1aE6b346dF36` on every chain, with the Relayer `0xdAe67bF2e570D4e835A27A6705D5F22c633fbfC3` as broadcaster ([#27](https://github.com/heraldprotocol/herald/issues/27)). Its source is verified on Sourcify (`match`) on each chain below, so anyone can check that `relayer()` is fixed in the bytecode.

| Chain            | Deploy tx                                                            | Gas     |
| ---------------- | -------------------------------------------------------------------- | ------- |
| Base Sepolia     | `0x5e341721b072178420909dfaaec27aa027674075ad2c45a37722d785e48051b2` | 272,146 |
| Arbitrum Sepolia | `0xe1c193df24623a85203443243feb0f7a80472377422482bd7b7437612655d7d5` | 272,146 |
| Arc testnet      | `0xf6822d9709bec99342e406d2d442640cbd2159d89d86c0afe8200c6330c01d8d` | 272,146 |
| Base             | `0x426b63e9237031c9ea6f29794cdff7d2b38b6af7c3bab2bf6b62d4090e6e5c34` | 272,146 |
| Arbitrum One     | `0x8d284b5f4a3a56c8473547b4e659b98a064cb2fe20b36982e35212c71489978d` | 272,146 |
| Arc              | `0x19a0cfb7adf58451c5975fb52ebc75d0f99a124237b6856fa77bf5fa968a6b51` | 272,146 |
| Robinhood        | `0x702e474484c0de1b83e2c171f8d9251ab4becb44c304e42c0dd98867f1bcceed` | 272,448 |
| Monad            | `0xbb83324da95e6f8d68d0843e8ff9f9132962a6c8ca298ebe3db9f5e8ec1eb982` | 357,834 |

Monad charges for the gas limit, so its row is Forge's estimate with its margin, not the gas the deploy used.

Every Receiving Address depends on the factory's address, which depends on the Relayer's address. Changing the Relayer key means a new factory and new Receiving Addresses everywhere.

**Superseded factories,** both on Base Sepolia and unused: `0x7FEd8668A3Af9abE2039C111A25f69dfdE1dE392` fixed the throwaway spike key `0x3c3e7579732039CeB39f92ccC7c59e4a43213152` as broadcaster, and `0x8615BdA1AA742dC9537b7C27C9A92401ab5Bb75D` is an earlier build without the `AlreadyDeployed` check. The spike runs below used `0x7FEd…E392`, so their accounts belong to it.

## Setting up an account on a chain

A fresh BasicAccount registers ERC-20 `transfer` but lets no role use it, and has no allowlisted contracts. Setup is three meta-transactions, each signed by the Signer as EIP-712 typed data on that chain and submitted by the Relayer as Broadcaster:

| #   | Bloxchain call                      | What it does                                                                                                                                                 | Gas on Base Sepolia |
| --- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| 1   | `guardConfigBatchRequestAndApprove` | `REGISTER_FUNCTION approve(address,uint256)` with operation `ERC20_APPROVE`, then `ADD_TARGET_TO_WHITELIST` for the chain's stablecoin                       | 1,243,565           |
| 2   | `roleConfigBatchRequestAndApprove`  | `ADD_FUNCTION_TO_ROLE` for `approve` on `OWNER_ROLE` with `SIGN_META_REQUEST_AND_APPROVE`, and on `BROADCASTER_ROLE` with `EXECUTE_META_REQUEST_AND_APPROVE` | 1,202,119           |
| 3   | `requestAndApproveExecution`        | `stablecoin.approve(Operator, type(uint256).max)`                                                                                                            | 468,520             |

Bloxchain builds the digest onchain, so the account must be deployed before the Signer signs. The Relayer deploys first, which takes seconds. Grants on Bloxchain's built-in operations are permanent, and that's fine here: the Signer only grants itself and the Relayer.

- **Both roles need a grant on `approve`.** Bloxchain checks that the submitter holds the execute action on the execution selector, not only that the signer holds the sign action. With only the owner grant, step 3 reverts `NoPermission(relayer)`. Both grants go in the one role batch, so it's still 3 signatures.
- **`handlerForSelectors` is `[approve]`.** A function registered through the guard batch is strict and names only itself as handler. `requestAndApproveExecution` doesn't enforce handler relations, and both roles already hold it.
- **Measured on Base Sepolia** with a test Signer (`0x13bFd00c2D9b7e38c38e66C96DcF78887Fa02a96`) on Receiving Address `0xbD71501FFB76D8Bc2729A33cC383a5abfdA12Daa` (Agent index 0). The deploy and the 3 setup transactions cost about 0.000114 ETH in total, L1 fees included:

  | Step           | Transaction                                                          |
  | -------------- | -------------------------------------------------------------------- |
  | Account deploy | `0x97daae429c7209a4a5cd645dd6d5faca80a416a7494cf80c22a44c8196674638` |
  | 1, guard batch | `0x6e555d5f1a2b6e51e8f5235ad014119eca6d95d94b6c00129997f1744db2d6fe` |
  | 2, role batch  | `0x572bd8bd1d84a003dd444a261514af1f83423cab7dbbc7a13c4d4169f21cecb3` |
  | 3, `approve`   | `0xe4bcc771e2a61d02b45181f67aef35013102d9fc67fad65c4fc7b69581db4641` |

  The fork test signs the raw digest with `vm.sign`. Only the live run covers the SDK's typed-data path. The script is `contracts/script/setup-account.ts`, and `contracts/test/AccountSetup.t.sol` checks the same sequence on a fork.

### The spender

Step 3 approves the Operator contract (`OPERATOR_ADDRESS`). Steps 1 and 2 don't name it, because they only name the stablecoin and `approve`.

- The first spike account at `0xbD71501F…12Daa` (Agent index 0) approved the placeholder `0x000000000000000000000000000000000000dEaD` before the Operator contract existed. A burn address can't spend it, and that account belongs to a throwaway Signer.
- The same test Signer's Agent index 1, Receiving Address `0x3FA8C6899a322feb654C150BbC98B6c94Eb24d88`, is set up against the Operator contract on Base Sepolia:

  | Step           | Transaction                                                          | Gas        |
  | -------------- | -------------------------------------------------------------------- | ---------- |
  | Account deploy | `0xb737b0a09fa6faa7bd87439fc41f58a92d7e698371447fd7292dbeac749d3a54` | 16,090,123 |
  | 1, guard batch | `0xdcbdbe0de1769be31e7e0d28c2abd1a1961de822a5c5ff7e188ad5408f66879f` | 1,243,565  |
  | 2, role batch  | `0x4114b84721d9f8348b21ee2faac8285ed8732eb134651a853dbfd25b1906bcb6` | 1,202,133  |
  | 3, `approve`   | `0x84bd30719af0b4d9a73ce0137b49f41eda571db67e32e96ecb53b4effa9174aa` | 468,952    |

- **The Relayer's own run** ([#13](https://github.com/heraldprotocol/herald/issues/13)), against a local Relayer Worker with the spike key: a fresh Signer `0x845bf2aF2416d2687230939F9253011197836A60` created Agent index 0, Receiving Address `0x35C32bb2997845EC5Da9d5f9a6152B7C57Aca84a`. A Payment of 1 USDC landed before the deploy ([`0x3b9a…b5ee`](https://sepolia.basescan.org/tx/0x3b9a68e6f5de4e8913019ad9370298a3539a1217b6f098d9987c97e772c1b5ee)) and was in the account afterwards. The status went from "not deployed" to "set up", and the Operator contract holds the maximum USDC allowance:

  | Step           | Transaction                                                          | Gas        |
  | -------------- | -------------------------------------------------------------------- | ---------- |
  | Account deploy | `0xd56c88320dd477912a2385814eaca1240d2d0b9b90a4495dea73dee0497dca6a` | 16,090,111 |
  | 1, guard batch | `0xb73862a878209c108a7193e0c212fb6bca7f180b942d1cf05b33121b3dea8d6a` | 1,243,133  |
  | 2, role batch  | `0x0027e72b6a64f972eb8654eaaf985abe660fc5a2760a543115c0f3f59a455f91` | 1,201,701  |
  | 3, `approve`   | `0xb22599cb704c2de38e68bdd927dfae74ae831ed922edc9f54269ca4476b808ce` | 468,508    |

- An Agent that moves to a new Operator version signs one more `requestAndApproveExecution` for the new spender on each chain.

## The Operator contract

The Operator contract runs Withdrawals. Withdrawal is its first operation type. A new feature ships as a new Operator version, and each Agent opts in with a new allowance on each chain.

### What the Signer signs

EIP-712 typed data, domain `{ name: "Herald Operator", version: "1", verifyingContract: Operator }`, deliberately **without `chainId`**:

```
Withdrawal(address account, uint256 nonce, uint256 deadline, uint256 destinationChainId, address destinationToken, address recipient, Transfer[] transfers)
Transfer(uint256 chainId, uint8 kind, address token, uint256 maxAmount, uint256 minPrice)
```

- `kind` is `BRIDGE`, `TRANSFER` or `SWAP`.
- `minPrice` is the minimum output for one whole input token, in the destination token's smallest units, used by `SWAP` ([ADR-0012](../adr/0012-min-price-per-whole-input-token.md)). The bridged amount isn't known exactly in advance, so the Approval fixes a price, not an output amount.
- `deadline` is 30 minutes after the Relayer builds the Withdrawal.

### What `run(withdrawal, index, route, signature)` checks

Anyone may call it. In practice the Relayer does.

1. `ecrecover` of the signature equals `IBlox(account).owner()`, the Signer.
2. `block.timestamp <= deadline`, and `transfers[index].chainId == block.chainid`.
3. The pair (Withdrawal hash, index) hasn't run on this chain before. Then it's marked as run.
4. The amount pulled is at most `maxAmount` and at most the account's balance.
5. Then, by kind:

| Kind       | What it does                                                                                                                   | What it checks                                                                                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TRANSFER` | Pulls the stablecoin and sends it to `recipient`                                                                               | Nothing else: the recipient comes from the signed Withdrawal                                                                                                             |
| `SWAP`     | Pulls the stablecoin into the Universal Router and calls the Trading API calldata unchanged (`swapSource: UNIVERSAL_ROUTER`)   | The target is the pinned Universal Router. The recipient's balance of `destinationToken` rose by at least `amountIn × minPrice / 10^decimals`, or the whole call reverts |
| `BRIDGE`   | Pulls the stablecoin, approves the pinned bridge contract for that amount, and calls the Trading API bridge calldata unchanged | The target is the pinned bridge contract. The decoded deposit sends to **the same account address** on `destinationChainId`, and its refund address is that account      |

6. Any input left in the Operator contract goes back to the account in the same transaction. The Operator contract never holds funds between calls.

### Pinned targets

The Universal Router and bridge (Across SpokePool) addresses differ per chain. The Operator contract keeps a table keyed by chain ID in its bytecode, so it still deploys to the same address everywhere. A route that targets anything else is refused. The exact bridge target and deposit format that the Trading API returns get pinned during the first spike.

### Version 1: `TRANSFER` only

The first Operator version ran every general check, and `TRANSFER` was its only kind. `BRIDGE` and `SWAP` reverted `UnsupportedKind(kind)`. It's superseded by version 2.

### Version 2: `TRANSFER` and `SWAP`

`contracts/src/Operator.sol` adds `SWAP` ([#15](https://github.com/heraldprotocol/herald/issues/15)). `BRIDGE` still reverts `UnsupportedKind(0)`.

- **`route`** for a `SWAP` is `abi.encode(address target, bytes data)`: the `/swap` transaction's `to` and `data`, unchanged. `value` is always 0, because the input is an ERC-20. `TRANSFER` ignores `route`.
- **Pinned Universal Router 2.1.2,** keyed by `block.chainid` in the bytecode and readable as `universalRouter()`: Base, Arbitrum, Arc, Robinhood, Monad and Base Sepolia, with the addresses in [integrations/uniswap.md](./integrations/uniswap.md#universal-router-212). Any other target, or any chain without one, reverts `UnpinnedTarget(target)` before anything moves.
- **`SWAP`** reads the recipient's balance of `destinationToken`, or its ETH balance when `destinationToken` is `0x0`. It then moves `amount` from the account straight into the router with `transferFrom` and calls the router. The router swaps its whole balance (`CONTRACT_BALANCE`) and pays the recipient. If the balance rose by less than `ceil(amount × minPrice / 10^decimals)`, `run` reverts `BelowMinPrice(received, minimum)` and nothing moves. The input never passes through the Operator contract, so there's nothing to return.
- **`run` is `nonReentrant`** (OpenZeppelin's transient guard), so a recipient contract can't run another Transfer in the middle of a swap and inflate the balance the check reads.
- The error `NotSignedByOwner` is now `WrongSigner`, because the glossary avoids "owner" for the Signer.
- The EIP-712 domain keeps `version: "1"`: the signed message is the same, and the new `verifyingContract` already separates Approvals for each version.

The Foundry fork tests in `contracts/test/OperatorSwap.t.sol` fork Base at block 65,987,487, the block of the recorded quote. They run `swap-classic-base-usdc-eth.json`'s calldata through a real Receiving Address and check that the recipient gets at least the quote's minimum. They also check that a `minPrice` above the quote reverts `BelowMinPrice`, and that a route to an unpinned target reverts `UnpinnedTarget`. They need an archive RPC for Base in `BASE_RPC_URL`.

An Agent moves to version 2 by signing setup step 3 again on each chain: `approve(OperatorV2, max)`. The dashboard's setup already asks for only the missing steps, because the Relayer reads the allowance to `OPERATOR_ADDRESS`.

### Version 3: `BRIDGE`

`contracts/src/Operator.sol` adds `BRIDGE` ([#16](https://github.com/heraldprotocol/herald/issues/16), [ADR-0020](../adr/0020-bridges-checked-against-a-signed-minimum.md)).

- **`route`** for a `BRIDGE` is `abi.encode(address target, bytes data)`, the `/swap` transaction of a Trading API `BRIDGE` quote, unchanged. It must be in canonical ABI layout, or `run` reverts `MalformedBridge`.
- **Pinned Across SpokePool,** keyed by `block.chainid` and readable as `spokePool()`: Base, Arbitrum, Arc, Robinhood and Monad, with the addresses in [integrations/uniswap.md](./integrations/uniswap.md#bridge-targets). No testnet has one, so a `BRIDGE` there reverts `UnpinnedTarget`. `stablecoin(chainId)` returns each of those chains' stablecoin, which a deposit must deliver.
- **The deposit** must be `depositV3` with an empty `message`, laid out as its 12 arguments in 13 words. Any bytes after them are ignored: the Trading API appends Across's 9-byte integrator tag `0x1dc0de0041940ec621`, which the SpokePool doesn't decode. Its refund address (`depositor`) and `recipient` must be the account (`WrongRefundAddress`, `WrongBridgeRecipient`). It must go to the Withdrawal's destination chain, which isn't the current chain (`WrongBridgeDestination`). `inputToken` must be the signed token and `outputToken` the destination chain's stablecoin (`WrongBridgeToken`). `inputAmount` must be at most `min(maxAmount, balance)` (`BridgeAmountTooLarge`), and `outputAmount` at least `ceil(inputAmount × minPrice / 10^decimals)` (`BelowMinPrice`).
- **`BRIDGE`** pulls exactly `inputAmount` into the Operator contract, approves the pool for it, calls the pool, resets the approval to 0 and sends anything left back to the account. `TransferRan` reports what the pool took. Anything else the account holds stays with it.
- The fork tests in `contracts/test/OperatorBridge.t.sol` fork Base at block 66,605,900, just after the recorded quote, and replay `swap-bridge-base-arbitrum-usdc.json`'s deposit against the real SpokePool, with the depositor and recipient set to the test account. They cover a successful bridge, a bridge that leaves later funds with the account, and each refusal above. They need an archive RPC for Base in `BASE_RPC_URL`.

An Agent moves to version 3 the same way, by signing setup step 3 again on each chain.

- **Kind values:** `BRIDGE` is 0, `TRANSFER` 1, `SWAP` 2.
- **The Withdrawal hash** used for replay protection is the full EIP-712 digest. `hashWithdrawal(withdrawal)` returns it.
- **Amount:** `min(maxAmount, balance of the account)`. If that's zero, `run` reverts `NothingToPull`, so the Transfer isn't marked as run and can still run when funds arrive, for example after a late bridge.
- **`TRANSFER`** calls `transferFrom(account, recipient, amount)`, so the funds never pass through the Operator contract.
- **Refusals:** `WrongSigner` (wrong signer, or anything changed after the Approval), `Expired`, `WrongChain`, `AlreadyRun`, `NothingToPull`, `UnsupportedKind`, `UnpinnedTarget` and `BelowMinPrice`, plus the `BRIDGE` refusals above. A malformed signature reverts with OpenZeppelin's `ECDSAInvalidSignature`.
- **Event:** `TransferRan(withdrawalHash, index, account, amount)`.

`@hrld/core/withdrawals` builds the Withdrawal, its typed data and its digest. The shared fixtures in `packages/core/tests/fixtures/withdrawals/digests.json` hold Withdrawals and their digests. The digests were checked against `cast wallet sign --data` (alloy's EIP-712 hashing), and both the Vitest and Foundry suites must reproduce them.

### Deployment

`contracts/script/DeployOperator.s.sol` deploys through CreateX with `deployCreate2` and the salt `0x000000000000000000000000000000000000000000686572616c642d6f707634` (`herald-opv4`), the same unpermissioned pattern as the factory ([ADR-0009](../adr/0009-factory-address-is-chain-independent.md)). The Operator contract has no constructor arguments, so its address depends only on its source and the compiler settings.

Version 4 is `0x6d0039b56aCdFE8ff648CB830B169dd270eAa1c3` on every chain below. Its source is verified on Sourcify (`match`) on each, and the Relayer reads it as `OPERATOR_ADDRESS`. On Monad the gas column is the charged limit, as for the factory.

| Chain            | Deploy tx                                                            | Gas       |
| ---------------- | -------------------------------------------------------------------- | --------- |
| Base             | `0x88b4c11ed4aaab742b6e220a283a55ec666a405bb1ddb3ea12cad0ed38e0917f` | 1,793,692 |
| Arbitrum One     | `0xdbec9a257f3b5671598113637bccd83faa2327f1b8415b93222b0956b086dc7c` | 1,793,692 |
| Arc              | `0xbbbc12b69588832f33c6273ebb4f05fca5d8a6f012ae9517a2a89f93281b2779` | 1,793,692 |
| Base Sepolia     | `0x007236b1e7d135455c79c8701e76f2eec7e37db64a0a160bce8d9fa99918d1eb` | 1,793,692 |
| Arbitrum Sepolia | `0xa87394cc713e52f79ed67490cd2fd59f030e96e0aecd005348e6943f04d80401` | 1,793,692 |
| Arc testnet      | `0x10668a3ba49cb1cd1d6b0a60f797771eb3a3059698ef0aae56ba8fd7aa269079` | 1,793,692 |
| Robinhood        | `0xb5572e61389e0582a1ec2ac27ff61ba4926c207013d27a17166068b4c9bb8e60` | 1,795,172 |
| Monad            | `0x26212895d33957b0417e60c20b913cf8dda7d28518bbd521d87ecc4fd17bb816` | 2,369,788 |

**Version 3,** `herald-opv3`, is `0xC8e5ffC954C4EE211bD81832BE053ce703d4bc4C` on the same five chains (deploy txs `0xd7d19f1e1e81ef55eefcdfa0a198ad8ae3fccf8d5d88808f7837b8ce633925a4`, `0xd10585823b311217bce8b9f04b92f3ccdc21c06d10a5379140bcf3fbd2a016b6`, `0xb40c3aa6e1bbc9f5a5b825f15ede852331b3ced8b7fdb7ea1d9e1b4f2a63d55f`, `0x560bddc0d701dddf5e23a5ffff7865c682dc75e966467408ba5c84a8ce490173` and `0xb543ccdac70769ad83197ba745d8b1f5a053b6a0d5cbf262b22466c55be5a371`). It required exactly 13 words of deposit, so it refused every real Trading API bridge with `MalformedBridge` because of Across's integrator tag. Its first mainnet run moved nothing: the bridge failed until the final Transfer ran, and the funds stayed on Base. It's superseded, and nothing was built against it apart from that run.

**Version 2,** `herald-opv2`, is `0xef95636B41D284653d6b04307273c78ADfBfD587` on Base Sepolia, Arbitrum Sepolia and Arc testnet (deploy txs `0xa6bdffaa755dc71cb4cdc6056cde0a4a78c02e2714658bf3f563f211cdd85c1e`, `0x05d93ac36258bf090afd6ac1a3b06e4ae4360a384d3735574b336b36d9af076d` and `0xc92f4384dd5b4a50010315ded10dc90575d3d60087156a2928d20b57fa963d8e`, 1,230,449 gas each). It's superseded. Withdrawals built against it keep its address in D1 and still run against it.

**Version 1,** `herald-opv1`, is `0x4A933eEcf901c9786A2c9E24e97FBF1bE98468f0` on Base Sepolia (deploy tx `0xec707305ccf07351ac621c923497740005bcf77a5c02c694288b2ad1a8e74e18`, 722,395 gas). It's superseded. Withdrawals built against it keep its address in D1 and still run against it. The live runs below used it.

**Live run on Base Sepolia.** `contracts/script/run-transfer.ts` built a Withdrawal of 20 USDC from Agent index 1's Receiving Address `0x3FA8C6899a322feb654C150BbC98B6c94Eb24d88` to the test Signer's wallet. It signed the Approval with a wallet client set to Ethereum mainnet (chain 1), and the Relayer submitted `run` on Base Sepolia in `0xe5b41179f3a0cd92558923f69df7351f6ba1433d57d3c0b3fcac87333b50d3e1`, using 123,646 gas. The recipient received all 20 USDC, `TransferRan` was emitted, and the Operator contract held nothing afterwards.

**Cross-chain runs on mainnet** ([#16](https://github.com/heraldprotocol/herald/issues/16)), against a local Relayer Worker with `MAINNET_ENABLED` on, driven by `contracts/script/run-cross-chain.ts`. The test Signer `0x13bFd00c2D9b7e38c38e66C96DcF78887Fa02a96` created Agent index 0 of factory `0x2369…dF36`, Receiving Address `0xD030aBD413c0a31f65C7F2a87A1F7a8ceb8dF43E`, which held 2 USDC on Base and 1 USDC on Arbitrum. The Relayer deployed and set it up on both chains through the HTTP API, and later on Arc, with 1 more USDC on Base for scenario 5.

| Withdrawal                                                                    | Transfers                                                                                                                                                                                                                                                                                                                                                                                                      | Approval to end |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 2 USDC to USDC on Arbitrum, paid to the Agent's own address so the funds stay | `BRIDGE` of 1 USDC on Base in `0xa503b19d3636d3f9390c21b73352be271dc3bd46198f96f1af68a82096fe338a` (177,640 gas), filled on Arbitrum in `0x8ec9e273b1081cd8bfa3dfca923a13cb4cb2fc5eb52aa1a1593b99d41bb45ed6` with 0.995145 USDC. `TRANSFER` of 1.995145 USDC on Arbitrum in `0x31746e650451c0a8e33e09763cf64fa97604d11fbf2156168c64eab94037e663` (106,680 gas)                                                 | 13 seconds      |
| Scenario 5: the whole Balance to USDC on Arc, paid to `0x16D7…F704b`          | `BRIDGE` of 1 USDC on Base in `0x1b79bfb5797beb56a937b3e100387816ff1e068f9f1f7a495edc84113bcc0027` (175,321 gas), filled on Arc in `0xa66bd2ce867a53e053fadc5684239d787b6c49fb127b5d5c7d3fbb343f91fd55`. `TRANSFER` of 0.994928 USDC on Arc in `0xd4ee5adfb1fa88d2f562441bdb48632e95f3be09bb4de6a60bbec70b72e1d19c` (120,172 gas)                                                                              | 9 seconds       |
| Scenario 3: the whole Balance to ETH on Base, paid to `0x16D7…F704b`          | `BRIDGE` of 1.995145 USDC on Arbitrum in `0x52fc36ffae52a1d764d521bfe847ead9dc97bb26ceacb97c64c892a930cf338a` (176,014 gas), filled on Base in `0x973be8c719601a3bd0f741222a9cab786e62286aeb8caa438287e489b0799914`. `SWAP` of 2.992649 USDC on Base in `0x1d42f5d88598967e7a6cdb8533b26291a31971b1aacc76079ec4f6f479ab8f1b` (219,482 gas), quoted at 0.002236741 ETH with a signed minimum of 0.002225557 ETH | 14 seconds      |

The recipient's ETH balance rose by 0.002237681 ETH in scenario 3, above the quote, and its Arc USDC by 0.994928 in scenario 5. Afterwards the Receiving Address held 0 USDC on Base, Arbitrum and Arc, and the Operator contract held nothing on any of them. The Infura RPCs answered `429` to bursts of calls, so these runs used the public RPCs of Base and Arbitrum and dRPC for Arc.

**Mainnet on the deployed Workers** ([#17](https://github.com/heraldprotocol/herald/issues/17)), on 2026-12-06, with `MAINNET_ENABLED` on and every mainnet RPC on Alchemy, since Infura answered `429` to most calls. The test Signer created the same Agent index 0 on the deployed Relayer as `herald-mainnet-demo.xhrld.eth`, and its Receiving Address `0xD030…F43E` held 1 USDC on Base, 1.05 USDC on Arbitrum and 1 USDG on Robinhood.

- **Payments.** OpenWallet paid $0.001 through `examples/paid-api` with `HERALD_ENV=mainnet` on Arc (`0xe707181e4339ee7f81ad706eac3ec895a9ada4e43dac139444c2a30ae96e87a5`, max fee 34 gwei), Robinhood in USDG (`0x34e7fc27b455d84c806b9d1bfbecb96768198d4f35ebb6dbfb69f786004d1a0a`) and Monad (`0x5d11935c189040aa75941a65173a8f9dc08fcd41ffdf8233e7891cbd36d92edf`, gas limit 180,899). The Payments log listed all three.
- **Setup on Robinhood.** The deploy used 16,090,325 gas of its 30M limit (`0x201366ca5295acd6f6f808a42d5fa95f5215f45bf5230be80ab2e961a9bfb8fa`), and the 3 setup transactions 1,243,758, 1,202,328 and 471,572 gas, about 0.00038 ETH in total.
- **Scenario 4,** the whole Balance to ETH on Base, paid to `0x16D7…F704b`: `BRIDGE` of 1.05 USDC on Arbitrum in `0x6ecd8880762ef4e9a8a1150f8a7e4a939d217f97d85703be1a6ef715efc5a0b2` (177,683 gas), filled on Base in `0xd568bb0f0203957fa315c29a2ef96bc6363d01699e04e008bbfd7d32c8019668`. `BRIDGE` of 1.001 USDG on Robinhood in `0x530c628cf8ebbb39cb14d2ab12300889621d112b0a67f08e29e8055a459cc65f` (182,583 gas), filled on Base in `0xf3904e9bcc251f5cae179d1a318abcbece057a8c7bee1351b9ac8f487f6d8b7b`. `SWAP` of 3.045526 USDC on Base in `0xeffcb11422553f5e5c274cbb18552ace216f31dbd93d3ebceec15f922539461f` (220,616 gas). The recipient's ETH rose by 0.002194033 ETH, the quoted output, 9 seconds after the Approval. Afterwards the Receiving Address and the Operator contract held nothing on Base, Arbitrum and Robinhood.
- **Pause.** With `MAINNET_ENABLED` set to `false` on both Workers through `cf workers secrets update`, with no deploy, `/health` listed only testnet, a Robinhood Payment was refused with `unsupported_network` and moved nothing, the Relayer listed only testnet chains, and the mainnet dashboard showed "Mainnet is paused". Set back to `true`, it showed the "Unaudited contracts. Use demo amounts only." banner.

**The Relayer's own run** ([#14](https://github.com/heraldprotocol/herald/issues/14)), against a local Relayer Worker with the spike key: the same test Signer's Agent index 1 held 2 USDC on Base Sepolia. The Relayer built a Withdrawal of the whole balance to the Signer's wallet, the Signer approved it with a wallet client set to Ethereum mainnet, and the Withdrawal's Durable Object submitted `run` in [`0x9e8f…7a7c`](https://sepolia.basescan.org/tx/0x9e8ff3e1f73cd4fa4ef2c0bb08594231451456e322551d7628d46c6d292d7a7c), using 106,666 gas. The status went from `Awaiting approval` to `Processing (0/1)` to `Completed`, the Transfer from `Pending` to `Submitted` to `Delivered`, and the recipient received 2 USDC. The Receiving Address and the Operator contract held nothing afterwards.

**From the dashboard** ([#14](https://github.com/heraldprotocol/herald/issues/14)), on the deployed Relayer and dashboard with the new factory: a Signer (`0x16D726c2052ac8FC26618A0e8dceDc03AF1F704b`) created Agent `pr43`, Receiving Address `0x5E8cD3117C87234628Ebe73ec617D270dCA04d11` (Agent index 0 of factory `0x2369…dF36`). It paid the Agent 1 USDC, set it up on Base Sepolia through the dashboard, and approved a Withdrawal of 1 USDC to its own wallet with one signature. The Relayer `0xdAe6…fbfC3` submitted `run` in [`0xb0cd…766e`](https://sepolia.basescan.org/tx/0xb0cdde962f35d132ed3e892fbaeb1322185cfacc8c0c8d1a6147a530eef1766e), using 106,654 gas, 18 seconds after the Withdrawal was built. The recipient received 1 USDC, and the Receiving Address and the Operator contract held nothing afterwards.

## Security rules

- **The Relayer can't move funds.** It holds the Broadcaster role, which only submits what the Signer signed. Without an Approval, the Operator contract pulls nothing.
- **No replay.** Each Transfer runs once, only on the chain it names, and only before the deadline. Bloxchain meta-transactions carry a per-signer nonce, the chain ID and the account address.
- **Bridges go to the Agent itself.** A bridge can only deliver to the same Receiving Address on the destination chain. If it fails or is late, the funds still belong to the Agent.
- **Swaps are checked by result.** The Uniswap calldata is passed through unchanged, as the API terms require. The minimum-output check and the pinned target make a bad route revert, not pay someone else.
- **Bloxchain can't check arguments.** Its rules cover which contract and which function, not recipient or amount. That's why the stablecoin allowance goes only to the Operator contract, and why the Signer never grants `transfer` to any other role.
- **Known risk:** the factory, the Operator contract and Bloxchain's BasicAccount are unaudited. A bug in the Operator contract would expose every allowance given to it. The mainnet demo uses $5 or less.
- **Known limit:** the Relayer's Broadcaster key is fixed in each deployed account. Rotating it needs a transaction from each Signer, because Bloxchain only lets the owner propose a new Broadcaster onchain.
