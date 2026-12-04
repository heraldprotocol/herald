import { describe, expect, it } from "vite-plus/test";
import { createTurnstile } from "../turnstile.ts";
import type { TurnstileHttp } from "../turnstile.ts";

function fakeHttp(reply: { status: number; body: string } | { throws: Error }) {
  const calls: Array<{ url: string; body: unknown }> = [];
  const http: TurnstileHttp = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    if ("throws" in reply) {
      throw reply.throws;
    }
    return { status: reply.status, text: async () => reply.body };
  };
  return { http, calls };
}

describe("verify", () => {
  it("passes a token siteverify accepts, sending the secret, token and IP", async () => {
    const { http, calls } = fakeHttp({ status: 200, body: '{"success":true,"error-codes":[]}' });

    const result = await createTurnstile({ secretKey: "secret", http }).verify("token", "1.2.3.4");

    expect(result.isOk()).toBe(true);
    expect(calls).toEqual([
      {
        url: "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        body: { secret: "secret", response: "token", remoteip: "1.2.3.4" },
      },
    ]);
  });

  it("fails a token siteverify rejects, with its error codes", async () => {
    const { http } = fakeHttp({
      status: 200,
      body: '{"success":false,"error-codes":["timeout-or-duplicate"]}',
    });

    const result = await createTurnstile({ secretKey: "secret", http }).verify("token", undefined);

    expect(result.isErr() && result.error).toMatchObject({
      _tag: "TurnstileFailedError",
      errorCodes: ["timeout-or-duplicate"],
    });
  });

  it("fails an empty token without calling siteverify", async () => {
    const { http, calls } = fakeHttp({ status: 200, body: '{"success":true}' });

    const result = await createTurnstile({ secretKey: "secret", http }).verify("", undefined);

    expect(result.isErr() && result.error).toMatchObject({
      _tag: "TurnstileFailedError",
      errorCodes: ["missing-input-response"],
    });
    expect(calls).toHaveLength(0);
  });

  it("reports siteverify unavailable when it answers with an error status", async () => {
    const { http } = fakeHttp({ status: 500, body: "oops" });

    const result = await createTurnstile({ secretKey: "secret", http }).verify("token", undefined);

    expect(result.isErr() && result.error).toMatchObject({
      _tag: "TurnstileUnavailableError",
      status: 500,
    });
  });

  it("reports siteverify unavailable when the request fails", async () => {
    const { http } = fakeHttp({ throws: new Error("network down") });

    const result = await createTurnstile({ secretKey: "secret", http }).verify("token", undefined);

    expect(result.isErr() && result.error).toMatchObject({ _tag: "TurnstileUnavailableError" });
  });
});
