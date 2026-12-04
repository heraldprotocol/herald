# Example paid API

A Provider's weather API on a stock `@x402/hono` server, taking Payments through `accepts()` from `@hrld/x402`.

```sh
HERALD_ENV=testnet HERALD_API_KEY=hrld_... AGENT_NAME=agent001.xhrld.eth vp run start
```

| Variable         | Meaning                                            |
| ---------------- | -------------------------------------------------- |
| `HERALD_ENV`     | `testnet` or `mainnet`                             |
| `HERALD_API_KEY` | The API key the dashboard showed once at sign-up   |
| `AGENT_NAME`     | The Agent to pay, for example `agent001.xhrld.eth` |
| `PORT`           | Defaults to `4021`                                 |

It serves:

- `GET /weather`, listing every chain `accepts()` returned, in Herald's chain order.
- `GET /weather/<chainId>`, for example `/weather/421614`, listing that chain first. OpenWallet pays with the first option it can, so a Buyer calls this route to pay from a chosen chain.

Each settled Payment shows in the Agent's payment log on the dashboard.
