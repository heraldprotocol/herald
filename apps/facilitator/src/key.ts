import { isHex, size } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { PrivateKeyAccount } from "viem/accounts";

export function facilitatorAccount(env: Env): PrivateKeyAccount {
  const key = env.FACILITATOR_KEY;
  if (!isHex(key, { strict: true }) || size(key) !== 32) {
    throw new Error("FACILITATOR_KEY must be a 32-byte hex private key.");
  }
  return privateKeyToAccount(key);
}
