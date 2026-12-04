import { encodeFunctionData, erc20Abi, isAddressEqual, maxUint256, parseAbi } from "viem";
import type { Address, Hex, PublicClient } from "viem";
import {
  approveSelector,
  bit,
  broadcasterRole,
  executeMetaRequestAndApprove,
  ownerRole,
  signMetaRequestAndApprove,
} from "./messages.ts";
import type { SetupStep } from "./messages.ts";

const factoryAbi = parseAbi([
  "function deploy(address signer, uint256 agentIndex) returns (address)",
]);

const accountAbi = parseAbi([
  "struct FunctionPermission { bytes4 functionSelector; uint16 grantedActionsBitmap; bytes4[] handlerForSelectors; }",
  "function getSignerNonce(address signer) view returns (uint256)",
  "function getFunctionWhitelistTargets(bytes4 functionSelector) view returns (address[])",
  "function getActiveRolePermissions(bytes32 roleHash) view returns (FunctionPermission[])",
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

export type AccountSetupState = {
  status: SetupStatus;
  nonce: bigint;
  steps: Array<SetupStep>;
};

type Permission = { functionSelector: Hex; grantedActionsBitmap: number };

function grants(permissions: ReadonlyArray<Permission>, action: number): boolean {
  return permissions.some(
    ({ functionSelector, grantedActionsBitmap }) =>
      functionSelector === approveSelector && (grantedActionsBitmap & bit(action)) !== 0,
  );
}

export async function readAccountSetup(
  client: PublicClient,
  args: {
    account: Address;
    signer: Address;
    stablecoin: Address;
    operator: Address;
    reader: Address;
  },
): Promise<AccountSetupState> {
  const [code, allowance] = await Promise.all([
    client.getCode({ address: args.account }),
    client.readContract({
      address: args.stablecoin,
      abi: erc20Abi,
      functionName: "allowance",
      args: [args.account, args.operator],
    }),
  ]);
  if (code === undefined || code === "0x") {
    return { status: "not_deployed", nonce: 0n, steps: [1, 2, 3] };
  }
  const view = { address: args.account, abi: accountAbi, account: args.reader } as const;
  const [nonce, whitelisted, ownerPermissions, broadcasterPermissions] = await Promise.all([
    client.readContract({ ...view, functionName: "getSignerNonce", args: [args.signer] }),
    client.readContract({
      ...view,
      functionName: "getFunctionWhitelistTargets",
      args: [approveSelector],
    }),
    client.readContract({ ...view, functionName: "getActiveRolePermissions", args: [ownerRole] }),
    client.readContract({
      ...view,
      functionName: "getActiveRolePermissions",
      args: [broadcasterRole],
    }),
  ]);
  const done: Record<SetupStep, boolean> = {
    1: whitelisted.some((target) => isAddressEqual(target, args.stablecoin)),
    2:
      grants(ownerPermissions, signMetaRequestAndApprove) &&
      grants(broadcasterPermissions, executeMetaRequestAndApprove),
    3: allowance > maxUint256 / 2n,
  };
  const steps = ([1, 2, 3] as const).filter((step) => !done[step]);
  return { status: done[3] ? "set_up" : "deployed", nonce, steps: done[3] ? [] : steps };
}
