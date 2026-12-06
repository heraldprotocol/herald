import { Result } from "better-result";
import type { Hex } from "viem";
import { z } from "zod";
import { AcrossStatusError } from "./errors.ts";

export type DepositStatus = "pending" | "filled" | "refunded";

const statusUrl = "https://app.across.to/api/deposit/status";

const statusResponse = z.object({ status: z.string() });

const notFound = z.object({ error: z.literal("DepositNotFoundException") });

export async function depositStatus(
  originChainId: number,
  depositTransaction: Hex,
): Promise<Result<DepositStatus, AcrossStatusError>> {
  const params = new URLSearchParams({
    originChainId: String(originChainId),
    depositTxHash: depositTransaction,
  });
  const reply = await Result.tryPromise({
    try: async () => {
      const response = await fetch(`${statusUrl}?${params.toString()}`);
      return { status: response.status, body: await response.json<unknown>() };
    },
    catch: (cause) => new AcrossStatusError({ originChainId, cause }),
  });
  return reply.andThen(({ status, body }): Result<DepositStatus, AcrossStatusError> => {
    if (status === 404 && notFound.safeParse(body).success) {
      return Result.ok("pending");
    }
    const parsed = statusResponse.safeParse(body);
    if (status !== 200 || !parsed.success) {
      return Result.err(new AcrossStatusError({ originChainId, cause: `status ${status}` }));
    }
    if (parsed.data.status === "filled") {
      return Result.ok("filled");
    }
    return Result.ok(parsed.data.status === "refunded" ? "refunded" : "pending");
  });
}
