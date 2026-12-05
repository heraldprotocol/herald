# Product

## The problem

A Provider that sells an API or MCP server through [x402](https://docs.x402.org) usually accepts USDC on one chain, almost always Base. A Buyer, often an AI agent, whose funds are on Arbitrum or Monad has to bridge first, or goes elsewhere. To accept more chains, the Provider has to run a wallet per chain, find a facilitator for each, and later collect funds spread across chains by hand.

Swapping each Payment into one chain doesn't work either. Bridges and swaps have minimums and fees far above the cents or fractions of a cent an API call costs.

## The idea

Settle each Payment on the Buyer's chain, and combine the funds later in one Withdrawal.

- The Provider creates an Agent with a readable name, `agent001.xhrld.eth`, and gets one Receiving Address that is the same on every chain. It manages no new key: its own wallet controls the address.
- Buyers pay per call on whatever chain they already hold stablecoins on, with their stock x402 client.
- The Provider withdraws everything into one chain and token whenever it wants, with one signature. The platform pays the gas.
- The platform never holds funds. Only the Provider's Signer can approve a Withdrawal, and onchain contracts check where the money goes.

## Who it's for

- **Provider:** a developer or company selling a payment-gated API or MCP server that wants more Buyers without more wallets.
- **Buyer:** a person or AI agent paying per request, for example with OpenWallet's `ows pay request`. A Buyer needs no account, no new client and no gas token.

## Main flows

### 1. Sign up and create an Agent

1. The Provider connects its EVM wallet. That wallet is its Signer.
2. The Signer signs a signup message.
3. The Provider picks an Agent name, for example `agent001`.
4. The platform computes the Agent's Receiving Address, issues `agent001.xhrld.eth`, which resolves through ENS to that address for every supported chain, and issues an API key.

Nothing is deployed on any chain yet, and the Provider pays nothing. Details: [02-accounts-signers.md](./02-accounts-signers.md).

### 2. Accept Payments

```ts
import { accepts, createFacilitator } from "@hrld/x402";

const facilitator = createFacilitator({ apiKey: process.env.API_KEY });

app.use(
  paymentMiddleware(
    {
      "GET /weather": {
        accepts: await accepts({
          name: "agent001.xhrld.eth",
          price: "$0.01",
          env: "mainnet",
          facilitator,
        }),
      },
    },
    new x402ResourceServer(facilitator),
  ),
);
```

`accepts()` returns one x402 payment option per chain, each paying into the Agent's Receiving Address. Details: [04-sdk.md](./04-sdk.md).

### 3. Get paid per call

A Buyer's stock x402 client picks the option for its chain and signs a payment. The Facilitator settles it and pays the gas. The stablecoin lands in the Receiving Address, even on a chain where the account isn't deployed yet. Details: [05-facilitator.md](./05-facilitator.md).

### 4. Withdraw

1. The Provider picks one Agent, an amount of its Balance, the destination chain and token, and the recipient address. The sources are the destination chain first, then other chains, each giving at least $1.
2. The Relayer gets Uniswap quotes and builds the Withdrawal.
3. If the Receiving Address isn't set up yet on a chain the Withdrawal touches, the Relayer deploys it and the Signer signs the one-time setup for that chain.
4. The Signer signs the Withdrawal once. This is the Approval.
5. On each source chain, the Relayer has the Operator contract carry out that chain's Transfer: a bridge to the Agent's own address on the destination chain, or the final transfer or swap to the recipient.

Details: [06-relayer.md](./06-relayer.md) and [03-contracts.md](./03-contracts.md).

## Withdrawal scenarios

| #   | Paid in                                             | Withdraw to  | Transfers                                                                                              | Testnet?                          |
| --- | --------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------ | --------------------------------- |
| 1   | 1 USDC on Base                                      | USDC on Base | Base: transfer to the recipient                                                                        | Yes                               |
| 2   | 1 USDC on Base                                      | ETH on Base  | Base: Uniswap swap, output to the recipient                                                            | Base Sepolia only, thin liquidity |
| 3   | 1 USDC on Base + 1 USDC on Arbitrum                 | ETH on Base  | Arbitrum: bridge to the Agent's address on Base. Base: one swap of everything, output to the recipient | No, mainnet only                  |
| 4   | USDC on Arbitrum + USDC on Base + USDG on Robinhood | ETH on Base  | Arbitrum and Robinhood: bridge to the Agent's address on Base. Base: one swap                          | No, mainnet only                  |
| 5   | 1 USDC on Base                                      | USDC on Arc  | Base: bridge to the Agent's address on Arc. Arc: transfer to the recipient                             | No, mainnet only                  |

Every route comes from the Uniswap Trading API. Cross-chain routes bridge through Across underneath. Neither has a cross-chain testnet. See [integrations/uniswap.md](./integrations/uniswap.md).

## What the platform pays for

| Cost                                                                 | Paid by     |
| -------------------------------------------------------------------- | ----------- |
| Gas to settle each Payment                                           | Facilitator |
| Deploying a Receiving Address on a chain, the first time it's needed | Relayer     |
| Submitting the one-time setup on each chain                          | Relayer     |
| Gas for every Transfer of a Withdrawal                               | Relayer     |

Swap and bridge fees come out of the funds being withdrawn, as quoted. There's no platform fee for the hackathon. Limits keep costs bounded: see [06-relayer.md](./06-relayer.md#limits).
