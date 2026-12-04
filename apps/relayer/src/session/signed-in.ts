import { getCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { database } from "../database.ts";
import { sessionCookie } from "./cookie.ts";
import { currentProvider } from "./sessions.ts";
import type { Provider } from "./sessions.ts";

export const signedIn = createMiddleware<{
  Bindings: Env;
  Variables: { provider: Provider };
}>(async (c, next) => {
  const provider = await currentProvider(
    database(c.env.DB),
    getCookie(c, sessionCookie),
    new Date(),
  );
  if (provider.isErr()) {
    if (provider.error._tag === "DatabaseError") {
      console.error(provider.error.message, provider.error.cause);
      return c.json(
        {
          error: {
            code: "unavailable",
            message: "The Relayer is unavailable right now. Retry shortly.",
          },
        },
        503,
      );
    }
    return c.json({ error: { code: "not_signed_in", message: "You're not signed in." } }, 401);
  }
  c.set("provider", provider.value);
  await next();
});
