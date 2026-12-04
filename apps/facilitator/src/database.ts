import { Result, TaggedError } from "better-result";
import { drizzle } from "drizzle-orm/d1";
import type { Context } from "hono";

export function database(d1: D1Database) {
  return drizzle(d1);
}

export type Database = ReturnType<typeof database>;

export class DatabaseError extends TaggedError("DatabaseError")<{
  operation: string;
  cause: unknown;
  message: string;
}> {
  constructor(args: { operation: string; cause: unknown }) {
    super({
      ...args,
      message: `The Facilitator's database failed to ${args.operation}. Retry, or inspect the attached cause.`,
    });
  }
}

export function query<T>(
  operation: string,
  run: () => Promise<T>,
): Promise<Result<T, DatabaseError>> {
  return Result.tryPromise({
    try: run,
    catch: (cause) => new DatabaseError({ operation, cause }),
  });
}

export function unavailable(c: Context, error: DatabaseError) {
  console.error(error.message, error.cause);
  return c.json(
    {
      error: {
        code: "unavailable",
        message: "The Facilitator is unavailable right now. Retry shortly.",
      },
    },
    503,
  );
}
