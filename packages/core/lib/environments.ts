/** Which set of chains a Provider accepts Payments on and withdraws on. */
export type Environment = "mainnet" | "testnet";

/**
 * The Environments the platform serves, given the platform's `MAINNET_ENABLED`
 * setting. Mainnet is on only when the setting is exactly `"true"`, so a
 * missing or mistyped value keeps it off.
 */
export function enabledEnvironments(mainnetEnabled: string | undefined): Array<Environment> {
  return mainnetEnabled === "true" ? ["mainnet", "testnet"] : ["testnet"];
}
