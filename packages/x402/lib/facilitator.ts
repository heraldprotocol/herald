import { HTTPFacilitatorClient } from "@x402/core/server";
import { facilitatorUrl } from "./platform.ts";

export type CreateFacilitatorOptions = { apiKey: string };

export function createFacilitator(options: CreateFacilitatorOptions): HTTPFacilitatorClient {
  const { apiKey } = options;
  if (typeof apiKey !== "string" || apiKey === "") {
    throw new Error(
      "createFacilitator() needs your Herald API key as apiKey. It was shown once when you signed up on the Herald dashboard. Read it from your server's environment, never from client code.",
    );
  }
  const headers = { Authorization: `Bearer ${apiKey}` };
  return new HTTPFacilitatorClient({
    url: facilitatorUrl,
    createAuthHeaders: async () => ({ supported: headers, verify: headers, settle: headers }),
  });
}
