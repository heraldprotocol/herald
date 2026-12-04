# `accepts()` looks up the Agent by name and lists only what the Provider's facilitators support

`accepts()` asks the platform's API for the Agent's Receiving Address and chains by Agent name. It then calls `getSupported()` on each facilitator it's given, and returns only options whose network and scheme a facilitator supports in the requested Environment. The stock x402 server exits the process at startup if any route option has no supporting facilitator, so returning a fixed list of chains would crash any Provider whose facilitator lacks one of them.

## Considered Options

- **Fixed list of every platform chain:** rejected. It crashes with any facilitator that lacks one chain.
- **Resolving the Agent name through ENS inside `accepts()`:** rejected to keep it simple for developers. The Provider's server would need an Ethereum RPC. The platform's API answers from its own records instead.
- **`env` on `createFacilitator` too:** rejected. Facilitators list mainnet and testnet together, and two settings that must match will eventually disagree. `env` lives only in `accepts()`, where it's required.

## Consequences

- `accepts()` is async and needs the platform's API and the facilitators at startup. It throws instead of falling back to cached or guessed addresses.
- Payments settled by other facilitators don't appear in the payment log, but they still reach the Receiving Address and can be withdrawn.
