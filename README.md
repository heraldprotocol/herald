<div align="center">
  <img src="assets/wordmark.svg" alt="Herald" height="64x">
</div>

---

Herald is a unified agentic payment protocol. It helps API providers reach more buyers: every AI agent that pays with x402, on any chain Herald supports.

- **Buyers do nothing.** They keep their existing x402 client and pay in the stablecoin they already hold, on their own chain, with no gas.
- **Providers add 3 lines of code.** They keep their stock x402 server and get paid on every chain into one address their own wallet controls.

```ts
import { accepts, createFacilitator } from "@hrld/x402";

const facilitator = createFacilitator({ apiKey: process.env.HERALD_API_KEY });

const routes = {
  "GET /weather": {
    accepts: await accepts({
      name: "weather.xhrld.eth",
      price: "$0.01",
      env: "mainnet",
      facilitator,
    }),
  },
};
```

Later, the Provider withdraws the whole Balance into one token on one chain with one signature. Herald pays all gas and never holds the funds.

[Dashboard](https://dashboard.heraldprotocol.xyz) · [Testnet dashboard](https://dashboard-testnet.heraldprotocol.xyz) · [SDK](./packages/x402/README.md) · [Examples](./examples/README.md)

## Integrations

- **Uniswap.** The Trading API quotes and builds every Withdrawal: transfers, swaps through the Universal Router, and cross-chain bridges.
- **ENS.** Every Agent gets a name such as `weather.xhrld.eth`, resolved through CCIP-Read to the same address on every chain, at no gas cost per Agent.
- **Bloxchain by ParticleCS.** Each Agent's Receiving Address is a Bloxchain account owned by the Provider's wallet, at the same address on every chain.
- **x402.** Stock `@x402/hono` servers and stock x402 clients work unchanged.
- **OpenWallet.** The example Buyer agent pays with `ows pay request`.
- **Across.** Bridges cross-chain Withdrawals, routed by the Uniswap Trading API.
- **Chains.** Base, Arbitrum, Arc, Robinhood Chain and Monad on mainnet. Base Sepolia, Arbitrum Sepolia and Arc testnet on testnet.
- **Stablecoins.** USDC, and USDG on Robinhood Chain.
- **Cloudflare.** Workers, Durable Objects and D1 run the Facilitator, the Relayer and the dashboard.

## Repo

| Path               | What it is                                         |
| ------------------ | -------------------------------------------------- |
| `packages/x402`    | `@hrld/x402`, the Provider SDK                     |
| `apps/dashboard`   | Provider dashboard: Agents, Payments, Withdrawals  |
| `apps/facilitator` | Checks and settles Payments, and pays their gas    |
| `apps/relayer`     | Agents, Agent names, account setup and Withdrawals |
| `contracts`        | Receiving Address factory, Operator, ENS resolver  |
| `examples`         | A paid API and a Buyer agent that pays it          |

```sh
vp install
vp run check
vp test
vp run contracts:test
```

Terms are defined in [GLOSSARY.md](./GLOSSARY.md), and decisions are recorded in [docs/adr](./docs/adr).
