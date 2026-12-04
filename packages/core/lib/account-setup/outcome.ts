import { decodeEventLog, isAddressEqual, parseAbi } from "viem";
import type { Address, Hex } from "viem";

const eventsAbi = parseAbi([
  "event TransactionEvent(uint256 indexed txId, bytes4 indexed functionHash, uint8 status, address indexed requester, address target, bytes32 operationType, bytes32 resultHash)",
]);

const completed = 5;

const terminal = new Set([4, completed, 6]);

export type Log = { address: Address; data: Hex; topics: ReadonlyArray<Hex> };

export function setupStepCompleted(logs: ReadonlyArray<Log>, account: Address): boolean {
  const outcomes = logs.flatMap((log) => {
    if (!isAddressEqual(log.address, account)) {
      return [];
    }
    const [signature, ...rest] = log.topics;
    if (signature === undefined) {
      return [];
    }
    try {
      const { args } = decodeEventLog({
        abi: eventsAbi,
        data: log.data,
        topics: [signature, ...rest],
      });
      return terminal.has(args.status) ? [args.status] : [];
    } catch {
      return [];
    }
  });
  return outcomes.length > 0 && outcomes.every((status) => status === completed);
}
