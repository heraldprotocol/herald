# @hrld/x402

Accept x402 Payments on every chain your facilitators support, into one [Herald](https://github.com/heraldprotocol/herald) Receiving Address. Keep your stock x402 server middleware.

```sh
npm i @hrld/x402 @x402/hono @x402/evm
```

```ts
import { accepts, createFacilitator } from "@hrld/x402";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";

const facilitator = createFacilitator({ apiKey: process.env.HERALD_API_KEY });

const routes = {
  "GET /weather": {
    accepts: await accepts({
      name: "agent001.xhrld.eth",
      price: "$0.01",
      env: "testnet",
      facilitator,
    }),
  },
};

const server = new x402ResourceServer(facilitator).register("eip155:*", new ExactEvmScheme());

app.use(paymentMiddleware(routes, server));
```

## `createFacilitator({ apiKey })`

Returns a stock `HTTPFacilitatorClient` for Herald's Facilitator, which sends your API key as `Authorization: Bearer <key>`.

## `accepts({ name, price, env, facilitator, scheme? })`

| Argument      | Meaning                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------- |
| `name`        | Your Agent name, for example `"agent001.xhrld.eth"`                                      |
| `price`       | Price per request in USD, for example `"$0.01"`, paid in each chain's default stablecoin |
| `env`         | `"mainnet"` or `"testnet"`. Required, with no default                                    |
| `facilitator` | One facilitator client or an array, the same value you pass to `x402ResourceServer`      |
| `scheme`      | `"exact"` (default) or `"upto"`, where `price` becomes the maximum                       |

It returns one stock x402 payment option per chain that is a Herald chain for `env`, covered by your Agent's records, and supported for `scheme` by at least one of your facilitators. So the stock server never fails at startup with `RouteConfigurationError`.

It looks your Agent up and calls `getSupported()` on each facilitator once per process. It throws if your Agent can't be looked up, a facilitator can't be read, or no chain is left. It never falls back to a cached or guessed address.
