import { Result, TaggedError } from "better-result";
import { drizzle } from "drizzle-orm/d1";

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
      message: `The Relayer's database failed to ${args.operation}. The request had no effect beyond what D1 committed before the failure. Retry, or inspect the attached cause.`,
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
