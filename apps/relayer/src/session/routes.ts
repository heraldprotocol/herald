import { createTurnstile } from "@hrld/core/turnstile";
import { matchError } from "better-result";
import { Hono } from "hono";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { validator } from "hono/validator";
import { isHex } from "viem";
import type { Hex } from "viem";
import { z } from "zod";
import { database } from "../database.ts";
import type { DatabaseError } from "../database.ts";
import { sessionCookie } from "./cookie.ts";
import type { NotSignedInError } from "./errors.ts";
import { currentProvider, endSession, issueNonce, sessionLifetimeMs, signIn } from "./sessions.ts";
import type { SignInError } from "./sessions.ts";

const signInBody = z.object({
  message: z.string().min(1).max(4096),
  signature: z.custom<Hex>((value) => isHex(value, { strict: true }), "Expected a hex signature"),
  turnstileToken: z.string().max(4096).optional(),
});

type Failure = { status: ContentfulStatusCode; code: string; message: string };

function present(error: SignInError | NotSignedInError | DatabaseError): Failure {
  return matchError(error, {
    MalformedSignInMessageError: (e): Failure => ({
      status: 400,
      code: "malformed_message",
      message: `The sign-in message is malformed: ${e.reason}.`,
    }),
    SignInDomainMismatchError: (e): Failure => ({
      status: 400,
      code: "wrong_domain",
      message: `The sign-in message is for ${e.received}, not ${e.expected}.`,
    }),
    SignInMessageExpiredError: (): Failure => ({
      status: 401,
      code: "message_expired",
      message: "The sign-in message has expired. Sign in again.",
    }),
    SignInMessageNotYetValidError: (): Failure => ({
      status: 401,
      code: "message_not_yet_valid",
      message: "The sign-in message isn't valid yet. Check your clock and sign in again.",
    }),
    WrongSignerError: (): Failure => ({
      status: 401,
      code: "wrong_signer",
      message:
        "The signature doesn't match the wallet in the message. Smart-contract wallets and passkeys can't be Signers.",
    }),
    SignInNonceRefusedError: (): Failure => ({
      status: 401,
      code: "nonce_refused",
      message: "This sign-in message was already used or has expired. Sign in again.",
    }),
    TurnstileFailedError: (e): Failure => ({
      status: 403,
      code: "turnstile_failed",
      message: `The bot check failed (${e.errorCodes.join(", ") || "no error code"}). Complete it again and retry.`,
    }),
    TurnstileUnavailableError: (): Failure => ({
      status: 503,
      code: "turnstile_unavailable",
      message: "The bot check is unavailable right now. Retry shortly.",
    }),
    NotSignedInError: (): Failure => ({
      status: 401,
      code: "not_signed_in",
      message: "You're not signed in.",
    }),
    DatabaseError: (): Failure => ({
      status: 503,
      code: "unavailable",
      message: "The Relayer is unavailable right now. Retry shortly.",
    }),
  });
}

function fail(c: Context, error: SignInError | NotSignedInError | DatabaseError) {
  if (error._tag === "DatabaseError" || error._tag === "TurnstileUnavailableError") {
    console.error(error.message, error.cause);
  }
  const { status, code, message } = present(error);
  return c.json({ error: { code, message } }, status);
}

export const sessionRoutes = new Hono<{ Bindings: Env }>()
  .post("/nonce", async (c) => {
    const nonce = await issueNonce(database(c.env.DB), new Date());
    if (nonce.isErr()) {
      return fail(c, nonce.error);
    }
    return c.json({ nonce: nonce.value }, 201);
  })
  .post(
    "/",
    validator("json", (value, c) => {
      const parsed = signInBody.safeParse(value);
      if (!parsed.success) {
        return c.json(
          { error: { code: "invalid_request", message: z.prettifyError(parsed.error) } },
          400,
        );
      }
      return parsed.data;
    }),
    async (c) => {
      const body = c.req.valid("json");
      const turnstile = createTurnstile({
        secretKey: c.env.TURNSTILE_SECRET_KEY,
        http: (url, init) => fetch(url, init),
      });
      const signedIn = await signIn(
        { db: database(c.env.DB), turnstile },
        {
          message: body.message,
          signature: body.signature,
          turnstileToken: body.turnstileToken,
          domain: new URL(c.req.url).host,
          remoteIp: c.req.header("cf-connecting-ip"),
          now: new Date(),
        },
      );
      if (signedIn.isErr()) {
        return fail(c, signedIn.error);
      }
      const { provider, apiKey, sessionToken } = signedIn.value;
      setCookie(c, sessionCookie, sessionToken, {
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
        path: "/",
        maxAge: sessionLifetimeMs / 1000,
      });
      return apiKey === undefined ? c.json({ provider }, 200) : c.json({ provider, apiKey }, 201);
    },
  )
  .get("/", async (c) => {
    const provider = await currentProvider(
      database(c.env.DB),
      getCookie(c, sessionCookie),
      new Date(),
    );
    if (provider.isErr()) {
      return fail(c, provider.error);
    }
    return c.json({ provider: provider.value }, 200);
  })
  .delete("/", async (c) => {
    const ended = await endSession(database(c.env.DB), getCookie(c, sessionCookie));
    if (ended.isErr()) {
      return fail(c, ended.error);
    }
    deleteCookie(c, sessionCookie, { path: "/", secure: true, httpOnly: true, sameSite: "Lax" });
    return c.body(null, 204);
  });
