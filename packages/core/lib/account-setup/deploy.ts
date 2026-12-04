import { encodeFunctionData, maxUint256, parseAbi } from "viem";
import type { Address, Hex } from "viem";

const factoryAbi = parseAbi([
  "function deploy(address signer, uint256 agentIndex) returns (address)",
]);

export type DeploySubmission = { to: Address; data: Hex; gas: bigint };

export function deploySubmission(args: {
  factory: Address;
  signer: Address;
  agentNumber: number;
  gas: bigint;
}): DeploySubmission {
  return {
    to: args.factory,
    gas: args.gas,
    data: encodeFunctionData({
      abi: factoryAbi,
      functionName: "deploy",
      args: [args.signer, BigInt(args.agentNumber)],
    }),
  };
}

export type SetupStatus = "not_deployed" | "deployed" | "set_up";

export function setupStatus(state: { deployed: boolean; allowance: bigint }): SetupStatus {
  if (!state.deployed) {
    return "not_deployed";
  }
  return state.allowance > maxUint256 / 2n ? "set_up" : "deployed";
}
