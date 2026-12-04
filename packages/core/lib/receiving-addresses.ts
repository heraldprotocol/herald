import { concatHex, encodeAbiParameters, getContractAddress, keccak256 } from "viem";
import type { Address } from "viem";

const basicAccountTemplate: Address = "0xcD82b509a099B69e612eBC8c20bBe9f900b17402";

export function predictReceivingAddress(args: {
  factory: Address;
  signer: Address;
  agentNumber: number;
}): Address {
  const salt = keccak256(
    encodeAbiParameters(
      [{ type: "address" }, { type: "uint256" }],
      [args.signer, BigInt(args.agentNumber)],
    ),
  );
  const cloneInitCode = concatHex([
    "0x3d602d80600a3d3981f3363d3d373d3d3d363d73",
    basicAccountTemplate,
    "0x5af43d82803e903d91602b57fd5bf3",
  ]);
  return getContractAddress({
    opcode: "CREATE2",
    from: args.factory,
    salt,
    bytecode: cloneInitCode,
  });
}
