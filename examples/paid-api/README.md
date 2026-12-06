# Example paid API

A Provider's weather API on a stock `@x402/hono` server, taking Payments through `accepts()` from `@hrld/x402`.

```sh
cp .env.example .env   # then fill in HERALD_API_KEY and AGENT_NAME
vp run start
```

It reads `examples/paid-api/.env` when the file exists. `vp run` starts the script in a clean environment, so variables set in the shell don't reach it. To set one from the shell instead, run `HERALD_ENV=mainnet vpx src/index.ts`, where a shell variable wins over the file.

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
