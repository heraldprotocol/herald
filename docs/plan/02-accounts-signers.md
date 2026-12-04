# Accounts and Signers

## The Signer

The Signer is the one EVM wallet with full control of a Provider: MetaMask, Rabby, a hardware wallet, or any other wallet backed by a plain private key (an EOA).

Smart-contract wallets can't be Signers. That includes Safe, Coinbase Smart Wallet and ERC-4337 accounts. Bloxchain checks signatures with `ecrecover` only, with no ERC-1271 support ([integrations/bloxchain.md](./integrations/bloxchain.md)). Passkeys are out for the same reason, and social login is out of scope.

There's one Signer per Provider. Changing it, or recovering after losing it, is out of scope for the hackathon. **If the Signer's key is lost, the funds in its Agents' Receiving Addresses are lost too.** The dashboard says so at signup.

## Signup

1. The Provider connects its wallet and completes a Cloudflare Turnstile check.
2. The Signer signs a signup message that names the platform, the wallet and an expiry.
3. The platform creates the Provider and issues an API key.

Signup creates nothing onchain. The Provider then creates its first Agent.

## Agents

A Provider can create up to 3 Agents. Each one is a separate seller with its own Agent name and its own Receiving Address. One Provider might run `weather.xhrld.eth` and `research.xhrld.eth` side by side, each with its own balance.

### Creating an Agent

1. The Provider picks a name. The platform checks it against the [name rules](./integrations/ens.md#name-rules).
2. The platform computes the Agent's Receiving Address from the Signer's wallet and the Agent's number (0, 1 or 2). The address is the same on every chain ([03-contracts.md](./03-contracts.md#the-factory)).
3. The Relayer stores the Agent. From then on `<name>.xhrld.eth` resolves to that address for every chain in the Environment, through the Relayer's ENS gateway ([integrations/ens.md](./integrations/ens.md)).

The Agent can take Payments right away. No account is deployed on any chain yet.

Agent names never change and are never reused. A rename would silently break every `accepts()` call that uses the old name.

Agent creation sends no transaction, but names are first come, first served and never reused, so it's limited to 3 Agents per Provider and rate limited to stop squatting. See [integrations/cloudflare.md](./integrations/cloudflare.md).

## Setting up a Receiving Address on a chain

A Receiving Address receives funds on every chain from the start. To send funds out on a chain, the account must exist there and be set up. This happens the first time a Withdrawal touches that chain:

1. The Relayer deploys the account through the platform's factory and pays for it. The Signer does nothing.
2. The Signer signs 3 messages on that chain, one time. The wallet switches network first.
   1. Allow the chain's stablecoin `approve` function.
   2. Let the Signer sign calls to it and the Relayer submit them.
   3. Give the Operator contract a standing allowance on the stablecoin.
3. The Relayer submits all three and pays the gas.

After that, every Withdrawal from that chain needs only the Approval. Details: [03-contracts.md](./03-contracts.md#setting-up-an-account-on-a-chain).

A fresh Bloxchain account can't move anything until it's set up. That's Bloxchain's default ("Vault"), not an error.

## The Approval

An Approval is one signature from the Signer over the whole Withdrawal, on every chain it touches.

1. The Relayer builds the Withdrawal: for each chain, the token and amount, the kind of Transfer (bridge, transfer or swap), the destination chain and token, the recipient, and the minimum price. It expires 30 minutes after it's built.
2. The dashboard shows it, and the wallet shows the same fields as EIP-712 typed data.
3. The Signer signs it with `eth_signTypedData_v4`. The signed domain has no chain ID, so MetaMask and Rabby accept it on whatever network the wallet is on, with no network switch. Each chain's Transfer names its own chain ID inside the message instead.
4. On each chain, the Operator contract recovers the signer, checks that it's the account's owner, and runs only what was signed.

After the Approval, nobody can change the amounts, recipients or minimum prices, the platform included. See [ADR-0003](../adr/0003-one-approval-per-withdrawal-via-operator.md).

**What is still trusted:** the dashboard code that shows the Withdrawal before the Signer signs. The wallet's typed-data view gives the Signer a second check.
