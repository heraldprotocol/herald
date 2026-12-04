import { bytesToString } from "viem";

export function decodeDnsName(bytes: Uint8Array): Array<string> | undefined {
  const labels: Array<string> = [];
  let offset = 0;
  while (offset < bytes.length) {
    const length = bytes[offset];
    if (length === 0) {
      return offset === bytes.length - 1 ? labels : undefined;
    }
    const end = offset + 1 + length;
    if (end > bytes.length) {
      return undefined;
    }
    labels.push(bytesToString(bytes.subarray(offset + 1, end)));
    offset = end;
  }
  return undefined;
}
