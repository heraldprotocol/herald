# Glossary

A platform that lets payment-gated APIs, MCP servers and agents get paid per call on any supported chain, into one address the Provider controls, and withdraw later into one chain and token.

## Language

### Parties

**Provider**:
A developer or company that signs up with a Signer and creates Agents to sell access to an API or an MCP server.
_Avoid_: User, merchant, seller

**Agent**:
One named seller that a Provider creates, with its own Receiving Address. Buyers pay an Agent per call. Every API, MCP server or AI agent sold on the platform is sold through an Agent.
_Avoid_: Bot, service, listing, account

**Buyer**:
A person or AI agent that pays an Agent per call.
_Avoid_: Customer, client, payer

**Signer**:
The one EVM wallet with full control of a Provider. Only the Signer can approve a Withdrawal. The dashboard labels it Owner.
_Avoid_: Main signer, login, backup signer

### Money

**Payment**:
One Buyer paying an Agent for one request, on the Buyer's chain.
_Avoid_: Transfer, charge, transaction

**Receiving Address**:
The address of one Agent, which Payments pay into. It is the same address on every chain, and it can receive funds on a chain before the platform has set it up there. The dashboard labels it Address; other addresses there are named for their role, such as Recipient or Token address.
_Avoid_: Wallet, deposit address, payTo, smart account

**Balance**:
What one Agent's Receiving Address holds, summed over every chain and read from the chains. It counts Payments settled by any Facilitator, and it is what a Withdrawal can move. The Provider sees one Balance; which chains hold it matters only to the Transfers.
_Avoid_: Earnings, revenue, funds

**Payments received**:
The sum of an Agent's Payments that the platform's Facilitator recorded over a period. It misses Payments settled by other Facilitators, so it can differ from the Balance.
_Avoid_: Earnings, revenue, volume

**Withdrawal**:
Moving funds out of one Agent's Receiving Address, from one or more chains, into one token on one chain the Provider picks. It has one overall status.
_Avoid_: Sweep, payout, cash out

**Transfer**:
The part of a Withdrawal that runs on one chain. A Withdrawal from Base and Arbitrum into ETH on Base has two Transfers. Each Transfer succeeds or fails on its own and has its own status.
_Avoid_: Leg, step, sub-withdrawal

**Approval**:
The Signer's one signature that authorizes a whole Withdrawal, on every chain it touches. Nothing in the Withdrawal can change after the Approval.
_Avoid_: Sweep Plan, consent, authorization

### Integration

**Environment**:
Either mainnet or testnet: which set of chains a Provider accepts Payments on and withdraws on. A Provider's Agents, their Agent names and Receiving Addresses, and its API keys are the same in both. Each Environment has its own dashboard.
_Avoid_: Network, mode, stage

**Agent name**:
The public name of an Agent, for example `agent001.xhrld.eth`, safe to ship in code. It tells the SDK which Receiving Address to list, and it never changes.
_Avoid_: Provider ID, handle, username, client ID

**API key**:
One named secret a Provider's server presents to the platform's Facilitator. A Provider can hold several, and each one is revoked on its own.
_Avoid_: Token, secret key, access key

**Facilitator**:
The service that checks and settles Buyers' Payments and pays the gas for them. A Provider can use the platform's Facilitator or another one.
_Avoid_: Settler, payment server

**Relayer**:
The platform service that carries out everything for Providers except Payments: creating Agents and their names, setting up Receiving Addresses, Withdrawals, and paying the gas they need. Only the platform runs it.
_Avoid_: Backend, sponsor, executor
