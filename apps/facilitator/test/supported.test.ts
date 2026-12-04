import { describe, expect, test } from "vite-plus/test";
import { bearer, facilitatorAddress, getSupported, newProvider } from "./fixtures.ts";

type ErrorBody = { error: { code: string; message: string } };

type SupportedBody = {
  kinds: Array<{ x402Version: number; scheme: string; network: string }>;
  signers: Record<string, Array<string>>;
};

describe("GET /supported", () => {
  test("refuses a request with no API key", async () => {
    const response = await getSupported();

    expect(response.status).toBe(401);
    const body: ErrorBody = await response.json();
    expect(body.error.code).toBe("missing_api_key");
  });

  test("refuses an API key the platform never issued", async () => {
    const response = await getSupported(bearer("hrld_not-a-real-key"));

    expect(response.status).toBe(401);
    const body: ErrorBody = await response.json();
    expect(body.error.code).toBe("invalid_api_key");
  });

  test("lists exact and upto on every testnet chain, and no mainnet chain while mainnet is off", async () => {
    const { apiKey } = await newProvider();

    const response = await getSupported(bearer(apiKey));

    expect(response.status).toBe(200);
    const body: SupportedBody = await response.json();
    const kinds = body.kinds.map(({ x402Version, scheme, network }) => ({
      x402Version,
      scheme,
      network,
    }));
    expect(kinds).toEqual([
      { x402Version: 2, scheme: "exact", network: "eip155:84532" },
      { x402Version: 2, scheme: "upto", network: "eip155:84532" },
      { x402Version: 2, scheme: "exact", network: "eip155:421614" },
      { x402Version: 2, scheme: "upto", network: "eip155:421614" },
      { x402Version: 2, scheme: "exact", network: "eip155:5042002" },
      { x402Version: 2, scheme: "upto", network: "eip155:5042002" },
    ]);
    expect(Object.values(body.signers).flat()).toContain(facilitatorAddress);
  });
});
