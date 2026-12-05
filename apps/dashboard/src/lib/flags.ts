export type Flag = "apiKeyManagement" | "withdrawAmount" | "crossChain" | "paymentsHistory";

export const fixtureMode = import.meta.env.DEV && import.meta.env.VITE_FIXTURES === "true";

function on(value: string | undefined): boolean {
  return fixtureMode || value === "true";
}

export const flags: Record<Flag, boolean> = {
  apiKeyManagement: on(import.meta.env.VITE_FLAG_API_KEY_MANAGEMENT),
  withdrawAmount: on(import.meta.env.VITE_FLAG_WITHDRAW_AMOUNT),
  crossChain: on(import.meta.env.VITE_FLAG_CROSS_CHAIN),
  paymentsHistory: on(import.meta.env.VITE_FLAG_PAYMENTS_HISTORY),
};

export const comingSoon = "Coming soon";
