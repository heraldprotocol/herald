# Bloxchain

[Bloxchain](https://docs.bloxchain.app) by Particle CS is a protocol for governed smart accounts on EVM chains. An account holds funds and only acts through role-checked requests, optionally behind a time lock. Each Agent's Receiving Address is one Bloxchain BasicAccount per chain, at the same address on every chain ([ADR-0001](../../adr/0001-receiving-addresses-are-bloxchain-accounts.md)).

Research date: early December 2026. Sources: the docs site (`llms.txt`), the [protocol repo](https://github.com/PracticalParticle/Bloxchain-Protocol) at `7f460af`, npm `@bloxchain/contracts` 2.0.0 and `@bloxchain/sdk` 2.0.2, and onchain reads. The docs are pinned to an older version and contradict the code in several places, so the code wins.

## Status

|                |                                                                                                                                                                                                                 |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product        | Beta                                                                                                                                                                                                            |
| Engine version | `EngineBlox.VERSION` "1.1.0", catalog `createx-v1.1.0`                                                                                                                                                          |
| Audit          | Nethermind NM_0828, May 2026: 0 critical, 0 high, 0 medium. Scope is `contracts/core` only. The deployed 1.1.0 core has changed since the audited commit. **BasicAccount and BasicFactory were never in scope** |
| License        | MPL-2.0 for contracts, SDK and docs. Commercial use is fine. Changed MPL files stay MPL, new files can use any license                                                                                          |
| Platform API   | None yet. Integration is the SDK and contracts only                                                                                                                                                             |

## Packages

- `@bloxchain/sdk` 2.0.2: viem only (peer `viem ^2.49`), ESM, no Node built-ins except three `Buffer.from` calls in error decoding. It bundles for Workers. Enable `nodejs_compat` so revert decoding can't throw.
- `@bloxchain/contracts` 2.0.0: Solidity sources, ABIs and `official-deployed-addresses.json`.
- **Trap:** the docs say to install major 1. `@bloxchain/contracts` 1.4.0 ships an older catalog with different addresses. Use contracts 2.0.0 with SDK 2.0.2.

## Official addresses (catalog `createx-v1.1.0`)

The same address on every official network, with byte-identical code (checked onchain):

| Contract                   | Address                                      |
| -------------------------- | -------------------------------------------- |
| BasicFactory               | `0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8` |
| BasicAccount (template)    | `0xcD82b509a099B69e612eBC8c20bBe9f900b17402` |
| EngineBlox (library)       | `0x3500b5A7B73d691b32Cec7BB7346DC16E78808a3` |
| SecureOwnableDefinitions   | `0x45Daf8A1ad56F9D6095Df38E562DDDcDBc2652e7` |
| RuntimeRBACDefinitions     | `0xeBF95EA80E5A5576f49b1458bAbbe5694E01C895` |
| GuardControllerDefinitions | `0xC3978841885f8C6f7B408B7264C63842d66D0b2C` |

Official networks that this plan uses: Base, Arbitrum One, Arc, Robinhood, Monad, Base Sepolia, Arbitrum Sepolia and Arc testnet. There's no Monad testnet deployment.

## Account model

- **BasicAccount** combines SecureOwnable, RuntimeRBAC and GuardController on one shared state machine, all run by the EngineBlox library. Clones are EIP-1167 proxies that can't be upgraded.
- **Roles:** Owner (1 wallet), Broadcaster (1 to 3, one set at deploy), Recovery (1). Owner and Recovery may be the same wallet. Custom roles are possible but unused here.
- **Time lock:** BasicAccount enforces 1 to 90 days. It only applies to the delayed request-then-approve path. Signed paths run at once.
- **Fresh accounts can't move anything.** ERC-20 `transfer` is registered but granted to nobody, and every allowlist is empty.
- **Permissions:** a role can be limited to a function selector and, per selector, an allowlist of target contracts. The allowlist is per account, not per role. **There are no argument checks**: no recipient, amount, spending cap, expiry or count limits.
- **Permanent grants:** 27 of the 30 built-in schemas, and every gate, can't be revoked except by deleting a custom role.
- **The owner can receive function grants:** RuntimeRBAC blocks adding or removing _wallets_ on protected roles, but `ADD_FUNCTION_TO_ROLE` on `OWNER_ROLE` is allowed.
- **No NFTs in:** no `onERC721Received` or `onERC1155Received`, and the fallback reverts, so `safeTransferFrom` into an account fails.
- **Native ETH in:** `receive()` accepts it, but the 2,300-gas stipend of `transfer`/`send` is too little, so use `call`.

## Meta-transactions

- EIP-712 domain: name `"Bloxchain"`, version from `protocolVersion()` ("1.1.0" for current deploys), `chainId`, and the account as `verifyingContract`. One signature works on one chain and one account only.
- **Signers must be EOAs.** Signatures are checked with raw `ecrecover` (65 bytes, low-s). There's no ERC-1271 or passkey path. Sign typed data, or sign the raw digest from a local key. **Never use `personal_sign`**: its EIP-191 prefix makes the signature fail.
- **Paths:** "One signature" (`requestAndApproveExecution`: request and approval in one signature, executed at once) and "Signed approval" (an onchain request plus a signed approval). This plan uses only the first.
- **Who submits:** a Broadcaster. It pays the gas but can authorize nothing on its own.
- **Nonces** are per signer and strictly sequential, so one Signer's meta-transactions must be submitted in order. `deadline` and `maxGasPrice` are part of the signed data.
- **One signature, one call.** There's no multicall. Config batches are the exception: up to 200 role or guard config actions per signature.
- There's no global revocation of a signed payload. It's valid until its deadline, until its nonce is used, or until the signer loses its role.

## Deployment

- `BasicFactory.cloneBlox*` reverts unless `msg.sender == initialOwner`, so the platform can't deploy or pay for a user's account through it. That's why the platform has its own factory ([03-contracts.md](../03-contracts.md#the-factory)).
- Deploy gas is about 16.2M. It has to be a direct EOA transaction under the 2^24 cap (EIP-7825) where that applies. Through our factory it measured 16,090,111 on Base Sepolia, 687,105 under the cap ([03-contracts.md](../03-contracts.md#the-factory)).

| Chain                          | Send gas limit (catalog) | Notes                                                                                                                                                                            |
| ------------------------------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base, Base Sepolia, Arc        | 16,777,216               | Our factory's deploy measured 16,090,111 on Base Sepolia                                                                                                                         |
| Arbitrum One, Arbitrum Sepolia | 25,000,000               | L1 posting cost counts inside the limit                                                                                                                                          |
| Robinhood                      | 16,777,216               | `eth_estimateGas` through our factory said 16,774,583 on 2026-12-06, L1 posting included. The Relayer sends with 30M, and pays only for gas used                                 |
| Monad                          | 25,000,000               | Charged on the limit, not on use: 2.55 MON per deploy at 102 gwei. `eth_estimateGas` through our factory said 16,559,012 on 2026-12-06. The Relayer sends with the catalog's 25M |
| Sepolia (not used)             | 100,000,000              | About 76.7M after Glamsterdam                                                                                                                                                    |

- CREATE2 addresses depend on the factory, the salt and the template, not on the chain. Funds sent to a predicted address before deployment are controlled by the account once it exists.

## Operation costs

Measured on Base Sepolia on a Receiving Address set up for the spike ([03-contracts.md](../03-contracts.md#setting-up-an-account-on-a-chain)):

| Operation                                                   | Gas        |
| ----------------------------------------------------------- | ---------- |
| Account deploy through our factory                          | 16,090,111 |
| `guardConfigBatchRequestAndApprove`, 2 actions              | 1,243,565  |
| `roleConfigBatchRequestAndApprove`, 2 actions               | 1,202,119  |
| `requestAndApproveExecution` of `approve` on the stablecoin | 468,520    |

The repo's test helper gave similar numbers: up to about 510k for `requestAndApproveExecution`, about 1.4M to 2.1M for a role batch and about 0.6M to 1.4M for a guard batch.

## Gotchas

- **A function grant needs both halves.** For a one-signature meta-transaction, the Signer's role needs `SIGN_META_REQUEST_AND_APPROVE` on the execution selector and the Broadcaster's role needs `EXECUTE_META_REQUEST_AND_APPROVE` on it. Granting only the owner reverts `NoPermission(broadcaster)` on execution.
- **Self-registered functions are strict.** `REGISTER_FUNCTION` sets `enforceHandlerRelations` and the selector itself as the only handler, so a grant on it must use `handlerForSelectors: [selector]`.
- **SDK signing:** `MetaTransactionSigner.signMetaTransactionWithWallet` signs EIP-712 typed data through the wallet. `signMetaTransaction` signs the raw digest from a private key instead. Both are accepted onchain.
- Only the Recovery wallet can start an ownership transfer, and adding a Broadcaster needs an onchain request from the Owner. The Relayer can't sponsor either. With Recovery = Owner and no recovery flow, neither is used here.
- Removing an allowlisted target while requests are pending blocks those requests. This plan never has pending requests.
- Some docs pages still say "Sepolia only" or "max 24 h time lock". The supported-networks page and the catalog are current.
- The docs' `?ask=` endpoint returned HTTP 500 throughout the research.
