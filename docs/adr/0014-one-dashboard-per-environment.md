# One dashboard per Environment

The dashboard is deployed once per Environment: `dashboard.heraldprotocol.xyz` for mainnet and `dashboard-testnet.heraldprotocol.xyz` for testnet. Each reads its Environment from its `ENVIRONMENT` variable, set at deploy time by `DASHBOARD_ENVIRONMENT`, and shows only that Environment's chains. One Facilitator and one Relayer serve both. The Environment is a developer's choice of where to run, not something a Provider flips mid-session, and one dashboard showing both would put test USDC and real USDC side by side in one Balance.

## Considered Options

- **One dashboard with an Environment switch in the header:** rejected. Every page would need the switch's state, and a Provider could approve a mainnet Withdrawal thinking it was testnet.

## Consequences

- A Provider signs in to each dashboard separately, because the session cookie belongs to one domain. Its Agents and API keys are the same on both.
- The mainnet dashboard shows one "Mainnet is paused" notice in place of every page when the Relayer's `MAINNET_ENABLED` is off.
