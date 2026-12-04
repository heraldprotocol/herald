import type { FacilitatorClient } from "@x402/core/server";
import type { SupportedKind } from "@x402/core/types";

const supported = new WeakMap<FacilitatorClient, Promise<ReadonlyArray<SupportedKind>>>();

export function supportedKinds(
  facilitator: FacilitatorClient,
): Promise<ReadonlyArray<SupportedKind>> {
  const cached = supported.get(facilitator);
  if (cached) {
    return cached;
  }
  const kinds = facilitator.getSupported().then(
    (response) => response.kinds,
    (error: unknown) => {
      throw new Error(
        "accepts() couldn't read a facilitator's supported networks with getSupported(). No payment options were built. Check the facilitator's URL and API key, then retry.",
        { cause: error },
      );
    },
  );
  supported.set(facilitator, kinds);
  kinds.catch(() => supported.delete(facilitator));
  return kinds;
}
