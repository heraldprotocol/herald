import { decodeEventLog, encodeFunctionData, isAddressEqual, parseAbi } from "viem";
import type { Address, Hex, Log } from "viem";
import { hashWithdrawal } from "./withdrawal.ts";
import type { Withdrawal } from "./withdrawal.ts";

export const operatorAbi = parseAbi([
  "struct Transfer { uint256 chainId; uint8 kind; address token; uint256 maxAmount; uint256 minPrice; }",
  "struct Withdrawal { address account; uint256 nonce; uint256 deadline; uint256 destinationChainId; address destinationToken; address recipient; Transfer[] transfers; }",
  "function run(Withdrawal withdrawal, uint256 index, bytes route, bytes signature)",
  "function hashWithdrawal(Withdrawal withdrawal) view returns (bytes32)",
  "event TransferRan(bytes32 indexed withdrawalHash, uint256 indexed index, address indexed account, uint256 amount)",
  "error WrongSigner()",
  "error WrongChain()",
  "error Expired()",
  "error AlreadyRun()",
  "error NothingToPull()",
  "error UnsupportedKind(uint8 kind)",
  "error UnpinnedTarget(address target)",
  "error BelowMinPrice(uint256 received, uint256 minimum)",
  "error MalformedBridge()",
  "error WrongBridgeRecipient(address recipient)",
  "error WrongRefundAddress(address depositor)",
  "error WrongBridgeDestination(uint256 chainId)",
  "error WrongBridgeToken(address token)",
  "error BridgeAmountTooLarge(uint256 inputAmount, uint256 available)",
]);

export function runCalldata({
  withdrawal,
  index,
  route,
  signature,
}: {
  withdrawal: Withdrawal;
  index: bigint;
  route: Hex;
  signature: Hex;
}): Hex {
  return encodeFunctionData({
    abi: operatorAbi,
    functionName: "run",
    args: [{ ...withdrawal, transfers: [...withdrawal.transfers] }, index, route, signature],
  });
}

export function transferRanAmount(
  logs: ReadonlyArray<Pick<Log, "address" | "topics" | "data">>,
  { withdrawal, index, operator }: { withdrawal: Withdrawal; index: bigint; operator: Address },
): bigint | undefined {
  const withdrawalHash = hashWithdrawal(withdrawal, operator);
  for (const log of logs) {
    if (!isAddressEqual(log.address, operator)) {
      continue;
    }
    const event = tryDecodeTransferRan(log);
    if (event && event.withdrawalHash === withdrawalHash && event.index === index) {
      return event.amount;
    }
  }
  return undefined;
}

function tryDecodeTransferRan({ topics, data }: Pick<Log, "topics" | "data">) {
  try {
    const decoded = decodeEventLog({
      abi: operatorAbi,
      eventName: "TransferRan",
      topics: [...topics],
      data,
      strict: true,
    });
    return decoded.args;
  } catch {
    return undefined;
  }
}
