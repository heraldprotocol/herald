# ENS

Every Agent has an Agent name, `<label>.xhrld.eth`, issued by the platform as onchain records in ENSv2 ([ADR-0004](../../adr/0004-agent-names-on-ensv2.md)). The name lives on Ethereum, or on Sepolia for testnet, and holds one address record per supported chain. Every record holds the same Receiving Address.

Research date: early December 2026.

## Status

- **ENSv2 has been live on Ethereum mainnet since about 2026-10-27.** The Universal Resolver (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`) runs the v2 code. New `.eth` registrations go through ENSv2: the v1 controller is disabled. Namechain was cancelled, and ENSv2 runs on L1 ([launch post](https://www.ens.domains/blog/post/ensv2-live-on-mainnet)).
- **Sepolia runs ENSv2 only.** Its registration fee is paid in a mock USDC that anyone can mint.
- **NameStone shut down on 2026-08-03.** Many tutorials still point to it.
- **`xhrld.eth` is available on both** (ETHRegistrar `isAvailable("xhrld")` returned `true` on 2026-12-04). Register it before the build starts.
- Contracts ([deployments](https://docs.ens.domains/learn/deployments)):

| Contract                 | Mainnet                                      | Sepolia                                      |
| ------------------------ | -------------------------------------------- | -------------------------------------------- |
| ETHRegistrar             | `0xd6d8369e55c94ae8afa714e6cf7ab5be54d5cc81` | `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3` |
| ETHRegistry              | `0xf60aba43e1f7f3dab1186ff03b561401c9df85e2` | `0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4` |
| PermissionedResolverImpl | `0x565b0f456a04ac9b48758190e90030623cff57c5` | `0x115eb53f0c60696633855f90b138178fb40b2b2c` |
| VerifiableFactory        | `0x77510ba162dfea3d8989e3f0928a691b345730d2` | `0xda70306c98e97ece36f997a21368e53298572991` |

## How Agent names are stored

- `xhrld.eth` gets a PermissionedResolver, deployed through VerifiableFactory and controlled by the Relayer's key.
- Each Agent name is a set of resolver records under it, written with `setAddress(name, coinType, address)`. Subnames can exist as records without tokens ([subnames](https://docs.ens.domains/ensv2/subnames)).
- The write API is new (ENSjs 5.2.5 or later). Its gas per Agent is unverified. The estimate is under $1 at current Ethereum gas, to be measured in step 2 of the build.

## Address records per chain

ENSIP-11 coin types are `0x80000000 | chainId`:

| Chain            | chainId | coinType   |
| ---------------- | ------- | ---------- |
| Base             | 8453    | 2147492101 |
| Arbitrum One     | 42161   | 2147525809 |
| Arc              | 5042    | 2147488690 |
| Robinhood        | 4663    | 2147488311 |
| Monad            | 143     | 2147483791 |
| Base Sepolia     | 84532   | 2147568180 |
| Arbitrum Sepolia | 421614  | 2147905262 |
| Arc testnet      | 5042002 | 2152525650 |

- Write an explicit record for each chain in the Environment. **Don't write the default EVM record** (`2147483648`). Under ENSIP-19 it would claim the address works on every EVM chain, including ones where it can never be deployed.
- No record for Ethereum mainnet itself (coinType 60), because Receiving Addresses don't exist there.
- Resolve with viem on an Ethereum or Sepolia client: `getEnsAddress({ name, coinType: toCoinType(chainId) })`. Without `coinType`, viem asks for coinType 60 and gets nothing.

## Who reads them

- The platform's API reads an Agent's records from ENS, caches them, and answers `accepts()` ([04-sdk.md](../04-sdk.md)). Providers' servers never need an Ethereum RPC.
- Anyone else can resolve the name in any ENS client to check where an Agent gets paid.
- No primary (reverse) names. Setting one needs a deployed account plus a registrar on that chain, and only Base and Arbitrum have one.

## Name rules

- Lowercase `a-z`, `0-9` and `-`, 3 to 32 characters, with no leading or trailing hyphen. Store the ENSIP-15-normalized label, and reject any input where normalizing it changes it.
- First come, first served.
- Reserved: `herald`, `heraldprotocol`, `hrld`, `xhrld`, `admin`, `api`, `pay`, `support`, `www`, well-known brand names, and anything that looks like `0x` followed by hex.
- Names never change and are never reused.
- Agent creation is free for Providers, so it's capped at 3 Agents per Provider and rate limited.

## What's trusted

The platform owns `xhrld.eth` and its resolver, so it could change an Agent's address record and redirect future Payments. This is a known trusted point for the hackathon. Records are written once and never edited. Handing each name's records to its Signer, or locking them, comes later.

## Fallback

If ENSv2 writes block the build, issue names through an offchain CCIP-Read resolver (ERC-3668) on `xhrld.eth` instead. It costs $0 per name and works with the same viem calls, but resolution then trusts the platform's gateway signer. The reference code is [ensdomains/offchain-resolver](https://github.com/ensdomains/offchain-resolver), last updated in 2024.
