# ENS

Every Agent has an Agent name, `<label>.xhrld.eth`. `xhrld.eth` is a real ENSv2 name on Ethereum, or on Sepolia for testnet, and its resolver sends every lookup to a gateway on the Relayer through CCIP-Read ([ADR-0008](../../adr/0008-agent-names-resolve-through-ccip-read.md)). The gateway answers from the Agents in D1 with one address record per supported chain. Every record holds the same Receiving Address. Nothing is written onchain when an Agent is created.

Research date: early December 2026.

## Status

- **ENSv2 has been live on Ethereum mainnet since about 2026-10-27.** The Universal Resolver (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`) runs the v2 code. New `.eth` registrations go through ENSv2: the v1 controller is disabled. Namechain was cancelled, and ENSv2 runs on L1 ([launch post](https://www.ens.domains/blog/post/ensv2-live-on-mainnet)).
- **Sepolia runs ENSv2 only.** Its registration fee is paid in a mock USDC that anyone can mint.
- **NameStone shut down on 2026-08-03.** Many tutorials still point to it.
- **`xhrld.eth` is available on both** (ETHRegistrar `isAvailable("xhrld")` returned `true` on 2026-12-04). Register it before the build starts.
- Contracts ([deployments](https://docs.ens.domains/learn/deployments)):

| Contract     | Mainnet                                      | Sepolia                                      |
| ------------ | -------------------------------------------- | -------------------------------------------- |
| ETHRegistrar | `0xd6d8369e55c94ae8afa714e6cf7ab5be54d5cc81` | `0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3` |
| ETHRegistry  | `0xf60aba43e1f7f3dab1186ff03b561401c9df85e2` | `0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4` |

## Costs

Measured on 2026-12-04 at 0.41 gwei and $1,554 per ETH.

| Item                                                | Cost                                                            | When                |
| --------------------------------------------------- | --------------------------------------------------------------- | ------------------- |
| Register `xhrld.eth` for a year                     | 8.00 USDC (`getRegisterPrice("xhrld", 1 year, USDC)`), plus gas | Yearly, on Ethereum |
| Deploy the offchain resolver, set it on `xhrld.eth` | Not measured yet. Expected under $1                             | Once per chain      |
| Each Agent                                          | $0                                                              | Never onchain       |

For comparison, onchain records in a PermissionedResolver measured 238k to 255k gas per Agent for 5 records on a mainnet fork, about $0.16 now and about $8 at 20 gwei. That's why names moved offchain.

## How Agent names resolve

1. A client asks the ENS Universal Resolver for `alice.xhrld.eth`. The name has no registry entry of its own, so the Universal Resolver uses the resolver of its parent, `xhrld.eth`, and calls `resolve(name, data)` on it (ENSIP-10).
2. The resolver reverts with `OffchainLookup` (ERC-3668), naming the gateway URL. There's one URL per Environment, so the Ethereum resolver's lookups get mainnet chains and the Sepolia resolver's get testnet chains, even if both resolvers share an address.
3. The gateway, a route on the Relayer, decodes the request, looks the label up in D1, and answers `addr(node, coinType)` for a chain in that Environment. Anything else, an unknown label, coinType 60 or the default EVM record, gets an empty answer.
4. The gateway signs the answer with a short expiry, using a key that holds no funds and signs nothing else.
5. The resolver's `resolveWithProof` checks the signature against its list of signers and returns the address.

viem follows CCIP-Read by default, so clients need no special code. The reference contract and gateway are [ensdomains/offchain-resolver](https://github.com/ensdomains/offchain-resolver), last updated in 2024. Step 2 of the build checks that ENSv2's Universal Resolver follows the wildcard and the lookup on Sepolia before anything else depends on it.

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

- Return an explicit record for each chain in the Environment. **Never return the default EVM record** (`2147483648`). Under ENSIP-19 it would claim the address works on every EVM chain, including ones where it can never be deployed.
- No record for Ethereum mainnet itself (coinType 60), because Receiving Addresses don't exist there.
- Resolve with viem on an Ethereum or Sepolia client: `getEnsAddress({ name, coinType: toCoinType(chainId) })`. Without `coinType`, viem asks for coinType 60 and gets nothing.

## Who reads them

- The platform's API answers `accepts()` from the Agents in D1, the same data the gateway serves ([04-sdk.md](../04-sdk.md)). Providers' servers never need an Ethereum RPC.
- Anyone else can resolve the name in any ENS client to check where an Agent gets paid.
- No primary (reverse) names. Setting one needs a deployed account plus a registrar on that chain, and only Base and Arbitrum have one.

## Name rules

- Lowercase `a-z`, `0-9` and `-`, 3 to 32 characters, with no leading or trailing hyphen. Store the ENSIP-15-normalized label, and reject any input where normalizing it changes it.
- First come, first served.
- Reserved: `herald`, `heraldprotocol`, `hrld`, `xhrld`, `admin`, `api`, `pay`, `support`, `www`, well-known brand names, and anything that looks like `0x` followed by hex.
- Names never change and are never reused.
- Agent creation is free for Providers, so it's capped at 3 Agents per Provider and rate limited.

## What's trusted

The platform owns `xhrld.eth`, its resolver and the gateway signing key, so it could change what an Agent's name returns and redirect future Payments. This is a known trusted point for the hackathon. The Relayer never edits an Agent's records once written, but that's a rule in D1, with no onchain history to check it against.

- If the gateway is down, Agent names don't resolve. Provider servers already running keep taking Payments, because `accepts()` looks the Agent up once per process.
- If the signing key leaks, an attacker can sign any address for any Agent. The resolver's owner rotates it with one transaction on each of Ethereum and Sepolia.
- Handing each name's records to its Signer, or moving them onchain, comes later.
