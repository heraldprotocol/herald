# ENS

Every Agent has an Agent name, `<label>.xhrld.eth`. `xhrld.eth` is a real ENSv2 name on Ethereum, or on Sepolia for testnet, and its resolver sends every lookup to a gateway on the Relayer through CCIP-Read ([ADR-0008](../../adr/0008-agent-names-resolve-through-ccip-read.md)). The gateway answers from the Agents in D1 with one address record per supported chain. Every record holds the same Receiving Address. Nothing is written onchain when an Agent is created.

Research date: early December 2026.

## Status

- **ENSv2 has been live on Ethereum mainnet since about 2026-10-27.** The Universal Resolver (`0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`) runs the v2 code. New `.eth` registrations go through ENSv2: the v1 controller is disabled. Namechain was cancelled, and ENSv2 runs on L1 ([launch post](https://www.ens.domains/blog/post/ensv2-live-on-mainnet)).
- **Sepolia runs ENSv2 only.** Its registration fee is paid in a mock USDC that anyone can mint.
- **NameStone shut down on 2026-08-03.** Many tutorials still point to it.
- **`xhrld.eth` is registered on Sepolia**, owned by `0xA2f8D16cD25E12d4008e3D7b205eABC0bBf9f414`. It's registered on mainnet too, by the same owner ([#26](https://github.com/heraldprotocol/herald/issues/26)).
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
| Deploy the offchain resolver, set it on `xhrld.eth` | See [Resolver deployments](#resolver-deployments)               | Once per chain      |
| Each Agent                                          | $0                                                              | Never onchain       |

For comparison, onchain records in a PermissionedResolver measured 238k to 255k gas per Agent for 5 records on a mainnet fork, about $0.16 now and about $8 at 20 gwei. That's why names moved offchain.

## How Agent names resolve

1. A client asks the ENS Universal Resolver for `alice.xhrld.eth`. The name has no registry entry of its own, so the Universal Resolver uses the resolver of its parent, `xhrld.eth`, and calls `resolve(name, data)` on it (ENSIP-10).
2. The resolver reverts with `OffchainLookup` (ERC-3668), naming the gateway URL. There's one URL per Environment, so the Ethereum resolver's lookups get mainnet chains and the Sepolia resolver's get testnet chains, even if both resolvers share an address.
3. The gateway, a route on the Relayer, decodes the request, looks the label up in D1, and answers `addr(node, coinType)` for a chain in that Environment. Anything else, an unknown label, coinType 60 or the default EVM record, gets an empty answer.
4. The gateway signs the answer with a short expiry, using a key that holds no funds and signs nothing else.
5. The resolver's `resolveWithProof` checks the signature against its list of signers and returns the address.

viem follows CCIP-Read by default, so clients need no special code. The contract in `contracts/src/OffchainResolver.sol` follows [ensdomains/offchain-resolver](https://github.com/ensdomains/offchain-resolver), last updated in 2024, with an owner who can change the gateway URL and the signers.

ENSv2's Universal Resolver follows the wildcard. Its `findResolver` walks the registries from the root and keeps the nearest ancestor's resolver, so `<label>.xhrld.eth` with no registry entry of its own uses `xhrld.eth`'s resolver. On 2026-12-05 on Sepolia, `getEnsAddress` resolved `test-agent.xhrld.eth` through the Universal Resolver to `0xbD71501FFB76D8Bc2729A33cC383a5abfdA12Daa` for Base Sepolia, Arbitrum Sepolia and Arc testnet, and to nothing with no `coinType` or the default EVM coinType. On 2026-12-05 on Ethereum, `pr43.xhrld.eth` resolved the same way for Base, Arbitrum, Arc, Robinhood and Monad. Rerun the check with `contracts/script/resolve-agent.ts`, adding `ENVIRONMENT=mainnet` for Ethereum.

The Universal Resolver calls the gateway through its batch gateway, which viem runs locally (`x-batch-gateway:true`). The gateway answers only `addr(node)` and `addr(node, coinType)`. Any other record, such as `text`, gets a 404, which viem's non-strict reads return as `null`.

## Resolver deployments

|             | Sepolia                                                                    | Ethereum                                                              |
| ----------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Resolver    | `0x2B1A6593216A3C37ae98F0E3464CC4E1437E60C0`                               | `0x5d470DA162D054e6d153E857f4a5c39dF2402032`                          |
| Gateway URL | `https://relayer.heraldprotocol.xyz/ens/testnet/{sender}/{data}.json`      | `https://relayer.heraldprotocol.xyz/ens/mainnet/{sender}/{data}.json` |
| Owner       | The deployer, `0x528dE0411Fff05624b416F3A5C06D31879c12039`                 | The same                                                              |
| Signer      | `ENS_GATEWAY_SIGNER_ADDRESS`, `0x6BE3d1a7327e05C172E8f8A391C769fEe1dF3237` | The same                                                              |

Each resolver takes its URL in its constructor, so the two have different addresses. CreateX lets any wallet send the deploy, and the owner of `xhrld.eth` sent both mainnet transactions. On 2026-12-06 the owner moved both gateway URLs from `herald-relayer.luckzivanius.workers.dev` to `relayer.heraldprotocol.xyz` with `setUrl` ([Sepolia tx](https://sepolia.etherscan.io/tx/0x482e44c358e0dc0e11c4874bba9cebbc7565145e05a5adc89483a64cc5b304ff), [Ethereum tx](https://etherscan.io/tx/0xe597bb992ffedbc8d6c771742bf68446358ef2a445acd0aeb03b1fcc6e859fee), 48,294 gas on Ethereum).

Gas, measured on 2026-12-05 at $1,554 per ETH:

| Step                                | Sepolia                                                                                                                       | Ethereum                                                                                                                                                 |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deploy the resolver through CreateX | 6,570,997 gas used ([tx](https://sepolia.etherscan.io/tx/0xbac5c018272ae510b5b40e895b9ffca58a9f8a68d88a57294d7326f1d309e89a)) | 1,015,657 gas used at 0.29 gwei, 0.00030 ETH or $0.46 ([tx](https://etherscan.io/tx/0x3942529248165ee53f87e82f2c7e585590c08df5dc2448f58592961c7344fab5)) |
| `setResolver` on `xhrld.eth`        | 41,620 gas used ([tx](https://sepolia.etherscan.io/tx/0x50e551efda48c50332f76476056b9cdb3fd66f3d782a792fcedeccf27791b93d))    | 40,420 gas used at 0.29 gwei, 0.000012 ETH or $0.02 ([tx](https://etherscan.io/tx/0xbf9a13123f9f05220ba0b68c8c8007ce6fe3334679b5c06cd886d83c680f705c))   |

The same deploy calldata used 1,015,657 gas on Ethereum and 6,570,997 on Sepolia. The cause of the gap isn't known.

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
