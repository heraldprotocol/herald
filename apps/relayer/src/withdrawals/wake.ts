export async function wakeWithdrawalRun(env: Env, withdrawalId: string, at: number): Promise<void> {
  const response = await env.WITHDRAWAL_RUN.getByName(withdrawalId).fetch(
    "https://withdrawal-run/wake",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ withdrawalId, at }),
    },
  );
  if (!response.ok) {
    throw new Error(`The Withdrawal run answered ${response.status}.`);
  }
}
