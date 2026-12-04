# SDK: `@hrld/x402`

The npm package `@hrld/x402` already exists at 0.1.0, published by us. This SDK replaces it, so its first release needs a version above 0.1.0.

The Provider keeps its stock x402 server middleware (`@x402/hono`, `@x402/express`, `@x402/next`). The SDK adds two functions.

```ts
import { accepts, createFacilitator } from "@hrld/x402";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";

const facilitator = createFacilitator({ apiKey: process.env.API_KEY });

const routes = {
  "GET /weather": {
    accepts: await accepts({
      name: "agent001.xhrld.eth",
      price: "$0.01",
      env: "mainnet",
      facilitator,
    }),
  },
};

app.use(paymentMiddleware(routes, new x402ResourceServer(facilitator)));
```

## `createFacilitator({ apiKey })`

Returns a stock `HTTPFacilitatorClient` pointed at the platform's Facilitator, with the API key in the `Authorization` header. The Provider can name it anything.

It has no `env` argument. The Facilitator's `GET /supported` lists mainnet and testnet networks together. The network ID on each Payment (`eip155:8453` is Base, `eip155:84532` is Base Sepolia) tells it which Environment a Payment belongs to.

## `accepts({ name, price, env, facilitator, scheme? })`

| Argument      | Required        | Meaning                                                                                                                                                             |
| ------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`        | Yes             | The Agent name, for example `"agent001.xhrld.eth"`. Whose Receiving Address to use                                                                                  |
| `price`       | Yes             | USD price per request, for example `"$0.01"`. The same on every chain                                                                                               |
| `env`         | Yes, no default | `"mainnet"` or `"testnet"`. Picks which chains to list, so a Provider never goes live on testnet chains by mistake                                                  |
| `facilitator` | Yes             | One facilitator client or an array, the same value passed to `x402ResourceServer`. No default ([ADR-0011](../adr/0011-accepts-takes-the-facilitator-explicitly.md)) |
| `scheme`      | No              | `"exact"` (default) or `"upto"`                                                                                                                                     |

### What it does

1. Asks the platform's API for the Agent, by name, once per process: the Relayer's public `GET /names/<name>`. The API answers with the Receiving Address and the chains its ENS records cover in each Environment. The Provider's server needs no Ethereum RPC. See [ADR-0002](../adr/0002-accepts-filtered-by-facilitator.md).
2. Calls `getSupported()` on each facilitator, once per process.
3. Returns one payment option for each chain that is in all three:
   - the platform's chains for `env`
   - the chains the Agent's records cover
   - the chains and scheme that at least one of the facilitators supports
4. Throws a clear error if nothing is left.

### Why it filters by the facilitator

The stock x402 server checks every route against the facilitators' `/supported` lists at startup. One option with an unsupported network or scheme throws `RouteConfigurationError`, and the background init exits the process. So `accepts()` must never return an option the Provider's facilitators can't settle. See [integrations/x402.md](./integrations/x402.md).

### Several facilitators

`x402ResourceServer` takes an array of facilitators and sends each network and scheme to the first one that supports it. A Provider can pass `[createFacilitator({ apiKey }), cdpFacilitator]`, and `accepts()` gets the same array.

A Provider that uses only another facilitator still gets paid into its Receiving Address, and Withdrawals still work, because balances are read from the chain. The dashboard's payment log only shows Payments the platform's Facilitator settled.

### Schemes

| Scheme                             | Offered on                           | Notes                                                                                                                                                                                        |
| ---------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exact`                            | Every chain                          | The default. EIP-3009: the Buyer pays exactly `price` straight to the Receiving Address                                                                                                      |
| `upto`                             | Chains whose facilitator supports it | `price` becomes the maximum. Uses Permit2 and pays straight to the Receiving Address                                                                                                         |
| `batch-settlement`, `auth-capture` | Not yet                              | These pay into an escrow or channel and need a `receiverAuthorizer` key that signs claims online. A Bloxchain account can't sign, so that key would have to be held on the Provider's behalf |

### Output

Each option is a stock x402 `PaymentOption`: `{ scheme, network, payTo, price }`. The stock server's scheme classes turn `price` into the chain's default token: USDC on Base, Arbitrum, Arc, Monad and their testnets, and USDG on Robinhood. They also add its EIP-712 `name` and `version`. Robinhood needs `@x402/evm` 2.31.0 or later.

## Caching and failures

- The Agent's address and chains, and `/supported` results, are cached in memory for the life of the process.
- If the platform's API is unreachable at startup, `accepts()` throws. It never falls back to an old or guessed address.
