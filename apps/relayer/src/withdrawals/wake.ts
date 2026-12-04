import { Result } from "better-result";
import { WithdrawalRunUnavailableError } from "./errors.ts";

export async function wakeWithdrawalRun(
  env: Env,
  withdrawalId: string,
  at: number,
): Promise<Result<void, WithdrawalRunUnavailableError>> {
  const response = await Result.tryPromise({
    try: () =>
      env.WITHDRAWAL_RUN.getByName(withdrawalId).fetch("https://withdrawal-run/wake", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ withdrawalId, at }),
      }),
    catch: (cause) => new WithdrawalRunUnavailableError({ withdrawalId, cause }),
  });
  return response.andThen((reply) =>
    reply.ok
      ? Result.ok(undefined)
      : Result.err(
          new WithdrawalRunUnavailableError({ withdrawalId, cause: `status ${reply.status}` }),
        ),
  );
}
