# Example Buyer agent

Pays the example paid API with [OpenWallet](https://openwallet.sh)'s `ows pay request`. The Buyer needs only the stablecoin, no gas.

1. Install OpenWallet: `npm i -g @open-wallet-standard/core`.
2. Create a wallet: `ows wallet create --name buyer`.
3. Send test USDC to the wallet's address on the chain to pay from, for example from [Circle's faucet](https://faucet.circle.com) on Base Sepolia, Arbitrum Sepolia or Arc testnet.
4. Pay:

```sh
echo OWS_WALLET=buyer > .env
vp run pay http://localhost:4021/weather/84532
```

Use `/weather/84532` for Base Sepolia, `/weather/421614` for Arbitrum Sepolia and `/weather/5042002` for Arc testnet. An unattended agent sets the wallet's passphrase in `OWS_PASSPHRASE`.

`OWS_WALLET`, `OWS_PASSPHRASE` and `PAID_API_URL` can also go in `examples/buyer-agent/.env` (copy `.env.example`). The script reads it when it exists. `vp run` starts the script in a clean environment, so `OWS_WALLET=buyer vp run pay ...` only works through the `.env` file, or as `OWS_WALLET=buyer vpx src/pay.ts <url>`, where a shell variable wins over the file. With `PAID_API_URL` set, `vp run pay` needs no URL argument.
