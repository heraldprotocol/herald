import { sha256, stringToBytes } from "viem";

export function hashApiKey(apiKey: string): string {
  return sha256(stringToBytes(apiKey)).slice(2);
}
