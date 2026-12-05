# Account setup answers once its transactions are sent, and the dashboard polls the chain status

`POST /agents/:agentId/chains/:chainId/deploy` and `POST .../setup` used to wait for each transaction's receipt, up to 90 seconds per step, so on a slow chain one request stayed open for minutes and a dropped connection showed an error for a setup that could still succeed ([#40](https://github.com/heraldprotocol/herald/issues/40)). Both routes now answer `202` as soon as the Relayer has broadcast their transactions in nonce order. Refusals that are known up front (wrong signer, bad signatures, chain unavailable) answer as before.

The Relayer records its last deploy or setup send per Agent and chain in the D1 table `setup_sends`: the action, the transaction hashes with their setup steps, when it sent them, and an error once one fails. `GET /agents/:agentId/chains` reads the account's status from the chain as before and adds `inFlight` (`deploy`, `setup` or `null`) and `error` per chain. While a send is recorded without an error, each `GET` checks its receipts in order. The first that reverted, or whose setup step's inner call failed, is stored as the error. A send the chain hasn't finished 3 minutes after it was sent is no longer reported in flight, so it can be sent again, but it isn't reported as an error either, because it may still be mined. Its receipts are still checked on later `GET`s. Once the chain reports the send's goal (`deployed` for a deploy, `set_up` for a setup), the record is deleted. Sending the same action again while one is in flight sends nothing more and answers `202` with the transactions already sent.

The dashboard's `setUpChain` polls `GET /agents/:agentId/chains` every 3 seconds after each send. It keeps the step running until the chain reports the next state, fails it with the reported error, and gives up after 5 minutes with a message to try again. A failed poll is retried on the next tick.

## Considered Options

- **A Durable Object per setup, driven by alarms:** rejected for now. Setup is at most 4 transactions the Relayer already serializes through `RelayerChain`, and the account's state on the chain is the truth a retry continues from. Polling that state needs one D1 row, not another Durable Object class.
- **Storing the sends in `RelayerChain`'s storage:** rejected. `RelayerChain` is keyed by chain and tracks the Relayer's nonces, not Agents. Looking up an Agent's sends there would take one Durable Object call per chain on every `GET`.
- **Deriving the status from the chain alone, without a record:** rejected. Without the hashes the Relayer can't tell a setup still in flight from one that reverted, so the dashboard couldn't show the error.

## Consequences

- Each `GET /agents/:agentId/chains` costs one more D1 query, plus one `eth_getTransactionReceipt` per unmined transaction of a send in flight.
- The Relayer stops reporting a send in flight after 3 minutes, before the dashboard gives up at 5, so pressing the button again after the dashboard gives up sends again instead of finding the old send still in flight. Until then the dashboard shows the step running, not failed.
- Two concurrent requests for the same action can both send, as before. The second deploy reverts and the second setup's steps revert on their used Signer nonces; once the chain reports the goal, neither is reported as an error.
