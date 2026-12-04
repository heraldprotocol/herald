import { Result, TaggedError } from "better-result";
import { z } from "zod";

export type TurnstileHttp = (
  url: string,
  init: { method: "POST"; headers: Record<string, string>; body: string },
) => Promise<{ status: number; text(): Promise<string> }>;

export type TurnstileConfig = { secretKey: string; http: TurnstileHttp };

export type Turnstile = {
  verify(token: string, remoteIp: string | undefined): Promise<Result<void, TurnstileError>>;
};

export class TurnstileFailedError extends TaggedError("TurnstileFailedError")<{
  errorCodes: Array<string>;
  message: string;
}> {
  constructor(args: { errorCodes: Array<string> }) {
    super({
      ...args,
      message: `The Turnstile check failed (${args.errorCodes.join(", ") || "no error code"}). Nothing was created. Complete the check again and resubmit.`,
    });
  }
}

export class TurnstileUnavailableError extends TaggedError("TurnstileUnavailableError")<{
  status: number | undefined;
  cause: unknown;
  message: string;
}> {
  constructor(args: { status?: number; cause?: unknown }) {
    super({
      status: args.status,
      cause: args.cause,
      message: `Turnstile's siteverify could not be reached (${args.status === undefined ? "no response" : `status ${args.status}`}). Nothing was created. Retry shortly.`,
    });
  }
}

export type TurnstileError = TurnstileFailedError | TurnstileUnavailableError;

const siteverifyUrl = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const siteverifyResponse = z.object({
  success: z.boolean(),
  "error-codes": z.array(z.string()).default([]),
});

export function createTurnstile({ secretKey, http }: TurnstileConfig): Turnstile {
  return {
    async verify(token, remoteIp) {
      if (token === "") {
        return Result.err(new TurnstileFailedError({ errorCodes: ["missing-input-response"] }));
      }
      const reply = await Result.tryPromise({
        try: async () => {
          const response = await http(siteverifyUrl, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ secret: secretKey, response: token, remoteip: remoteIp }),
          });
          return { status: response.status, text: await response.text() };
        },
        catch: (cause) => new TurnstileUnavailableError({ cause }),
      });
      return reply.andThen(({ status, text }): Result<void, TurnstileError> => {
        if (status !== 200) {
          return Result.err(new TurnstileUnavailableError({ status }));
        }
        const parsed = Result.try(() => siteverifyResponse.parse(JSON.parse(text)));
        if (parsed.isErr()) {
          return Result.err(new TurnstileUnavailableError({ status, cause: parsed.error }));
        }
        return parsed.value.success
          ? Result.ok(undefined)
          : Result.err(new TurnstileFailedError({ errorCodes: parsed.value["error-codes"] }));
      });
    },
  };
}
