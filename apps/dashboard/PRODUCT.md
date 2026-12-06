# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: a Provider, a developer or small company that sells an API, MCP server or AI agent per call through x402. They come to the dashboard to create Agents, get an API key for their server, check that Payments arrived, and withdraw an Agent's Balance into one token on one chain. Visits are short and task-driven, on a desktop browser with a browser wallet (MetaMask, Rabby) installed.

Secondary: ETHGlobal judges watching a 4-minute demo on a projector. The Overview and the Withdraw flow must read at a glance from across a room.

## Product Purpose

Herald lets payment-gated APIs, MCP servers and agents get paid per call on any supported chain into one Receiving Address per Agent that the Provider's own wallet controls, then withdraw later into one chain and token with one Approval. The dashboard is where the Provider runs all of that. Success is a Provider going from sign-in to a working API key and Agent in a few minutes, and from Balance to completed Withdrawal without having to understand chains, bridges or account setup.

## Positioning

Buyers pay on their own chain, and nothing is swapped per Payment. Funds sit in a Bloxchain account the Provider's Signer owns, so the platform never holds funds, and one Signer signature moves a whole Withdrawal across chains. The platform pays every gas fee.

## Operating Context

- Two separate dashboards, one per Environment: `herald-dashboard.luckzivanius.workers.dev` for mainnet and `herald-dashboard-testnet.luckzivanius.workers.dev` for testnet, until `app.heraldprotocol.xyz` and `testnet.heraldprotocol.xyz` are set up. Both talk to the same Relayer, so Agents and API keys are the same on both.
- Sign-in is Sign-In with Ethereum from the Provider's EOA wallet. The connected wallet must be the Signer to approve a Withdrawal.
- The first Withdrawal on a chain deploys and sets up the Receiving Address there: 3 setup signatures with a network switch, then the Approval. Later Withdrawals need one signature.
- Withdrawal quotes come from the Uniswap Trading API. Building a Withdrawal counts toward a daily limit of 10 per Agent.

## Capabilities and Constraints

- Pages: Sign in, Overview, Agents (list and detail), Payments, Withdraw (with history), API keys.
- Up to 3 Agents per Provider. Agent names are `<label>.xhrld.eth`, 3 to 32 lowercase letters, digits and hyphens, and never change. Agents can't be renamed or deleted.
- Several named API keys per Provider, each shown once at creation and revoked on its own.
- Withdrawals: the Provider picks an Agent and an amount of its Balance, then the destination chain, token and recipient. Herald draws from whichever chains hold the Balance. The token is the chain's stablecoin, its native token, or a pasted token address. Per-chain Transfers appear only in the detail of what the wallet signs.
- Payments: every Agent's Payments in a date range of up to 30 days in the browser's time zone, newest first, defaulting to the last 30 days, and Payments received per day over the same range. The Overview and Agent page chart the last 7 or 30 days.
- Cross-chain Withdrawals run on mainnet behind the `crossChain` flag. Testnet shows them disabled as "Mainnet only", because no testnet has a bridge route. A dev-only fixture mode turns every flag on with fake data.
- Mainnet shows an "unaudited contracts, demo amounts only" banner. Uniswap routes show "Powered by Uniswap Labs" and link to Uniswap's terms.
- Terminology follows the repo's GLOSSARY.md: Provider, Agent, Buyer, Payment, Balance, Payments received, Withdrawal, Transfer, Approval, Environment, Agent name, API key. On screen the Signer is labelled Owner and the Receiving Address is labelled Address. Never "user", "earnings", "wallet" for an Agent's Address, or "sweep".

## Brand Commitments

- Name: Herald.
- Logo: `assets/logo.svg` (a blue square mark) and `assets/wordmark.svg`. The primary color is the logo's blue, `#006AFF`.
- The wordmark is set in Josefin Sans and that face is used for the wordmark only.
- Light and dark themes, following the system by default.
- Layout: all navigation lives in the header (logo left, page tabs centered, profile right). No sidebar.

## Evidence on Hand

- Real chains, tokens and Withdrawal statuses from `@hrld/core/environments` and the Relayer API.
- No customers, testimonials, usage numbers or pricing exist. Never invent them. Fixture data in dev mode is labelled as fixture data.

## Product Principles

0. Say less. Every label, hint and line earns its place or goes: no text that repeats a heading, explains the obvious, or apologises for a missing feature beyond its one "Coming soon" label.

1. One Balance, no chains. The Provider sees one Balance per Agent and never has to think about which chain a Payment landed on. A chain is chosen only where the money leaves: the Withdrawal's destination.
2. One action, many steps hidden. Setup, network switching and signatures run inside one button with visible progress.
3. Say what the wallet will sign. Amounts, chains, recipient and minimum output on screen match the typed data exactly.
4. Never pretend. Unfinished features are visible and labelled, never faked outside dev fixture mode.

## Accessibility & Inclusion

WCAG 2.2 AA. Projector legibility for the demo: key figures and statuses readable at a distance, status never carried by colour alone.
