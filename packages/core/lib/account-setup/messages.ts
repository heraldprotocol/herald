import { Result, TaggedError } from "better-result";
import {
  concatHex,
  encodeAbiParameters,
  encodeFunctionData,
  isAddressEqual,
  keccak256,
  maxUint256,
  parseAbi,
  parseAbiParameters,
  recoverTypedDataAddress,
  toFunctionSelector,
  toHex,
  zeroAddress,
} from "viem";
import type { Address, Hex } from "viem";

export type SetupStep = 1 | 2 | 3;

export type AccountSetup = {
  chainId: number;
  account: Address;
  signer: Address;
  stablecoin: Address;
  operator: Address;
  nonce: bigint;
  deadline: bigint;
};

export type SetupSubmission = { step: SetupStep; to: Address; data: Hex; gas: bigint };

const bloxchainVersion = "1.1.0";

const signMetaRequestAndApprove = 3;

const executeMetaRequestAndApprove = 6;

const approveSignature = "approve(address,uint256)";

const approveSelector = toFunctionSelector(approveSignature);

const ownerRole = keccak256(toHex("OWNER_ROLE"));

const broadcasterRole = keccak256(toHex("BROADCASTER_ROLE"));

const actionsParameters = parseAbiParameters("(uint8 actionType, bytes data)[]");

const metaTransactionStructs = [
  "struct TxParams { address requester; address target; uint256 value; uint256 gasLimit; bytes32 operationType; bytes4 executionSelector; bytes executionParams; }",
  "struct PaymentDetails { address recipient; uint256 nativeTokenAmount; address erc20TokenAddress; uint256 erc20TokenAmount; }",
  "struct TxRecord { uint256 txId; uint256 releaseTime; uint8 status; TxParams params; bytes32 message; bytes32 resultHash; PaymentDetails payment; }",
  "struct MetaTxParams { uint256 chainId; uint256 nonce; address handlerContract; bytes4 handlerSelector; uint8 action; uint256 deadline; uint256 maxGasPrice; address signer; }",
  "struct MetaTransaction { TxRecord txRecord; MetaTxParams params; bytes32 message; bytes signature; bytes data; }",
] as const;

const handlersAbi = parseAbi([
  ...metaTransactionStructs,
  "function guardConfigBatchRequestAndApprove(MetaTransaction metaTx) returns (uint256)",
  "function roleConfigBatchRequestAndApprove(MetaTransaction metaTx) returns (uint256)",
  "function requestAndApproveExecution(MetaTransaction metaTx) returns (uint256)",
]);

type Handler = (typeof handlersAbi)[number] & { type: "function" };

type Call = {
  handler: Handler["name"];
  target: Address;
  gasLimit: bigint;
  operationType: Hex;
  executionSelector: Hex;
  executionParams: Hex;
  submitGas: bigint;
};

const types = {
  MetaTransaction: [
    { name: "txRecord", type: "MetaTxRecord" },
    { name: "params", type: "MetaTxParams" },
    { name: "data", type: "bytes" },
  ],
  MetaTxRecord: [
    { name: "txId", type: "uint256" },
    { name: "params", type: "TxParams" },
    { name: "payment", type: "PaymentDetails" },
  ],
  TxParams: [
    { name: "requester", type: "address" },
    { name: "target", type: "address" },
    { name: "value", type: "uint256" },
    { name: "gasLimit", type: "uint256" },
    { name: "operationType", type: "bytes32" },
    { name: "executionSelector", type: "bytes4" },
    { name: "executionParams", type: "bytes" },
  ],
  MetaTxParams: [
    { name: "chainId", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "handlerContract", type: "address" },
    { name: "handlerSelector", type: "bytes4" },
    { name: "action", type: "uint8" },
    { name: "deadline", type: "uint256" },
    { name: "maxGasPrice", type: "uint256" },
    { name: "signer", type: "address" },
  ],
  PaymentDetails: [
    { name: "recipient", type: "address" },
    { name: "nativeTokenAmount", type: "uint256" },
    { name: "erc20TokenAddress", type: "address" },
    { name: "erc20TokenAmount", type: "uint256" },
  ],
} as const;

const noPayment = {
  recipient: zeroAddress,
  nativeTokenAmount: 0n,
  erc20TokenAddress: zeroAddress,
  erc20TokenAmount: 0n,
};

function bit(action: number): number {
  return 1 << action;
}

function grantApprove(role: Hex, action: number): Hex {
  return encodeAbiParameters(parseAbiParameters("bytes32, (bytes4, uint16, bytes4[])"), [
    role,
    [approveSelector, bit(action), [approveSelector]],
  ]);
}

function call(step: SetupStep, setup: AccountSetup): Call {
  switch (step) {
    case 1:
      return {
        handler: "guardConfigBatchRequestAndApprove",
        target: setup.account,
        gasLimit: 1_000_000n,
        operationType: keccak256(toHex("CONTROLLER_CONFIG_BATCH")),
        executionSelector: toFunctionSelector("executeGuardConfigBatch((uint8,bytes)[])"),
        executionParams: encodeAbiParameters(actionsParameters, [
          [
            {
              actionType: 2,
              data: encodeAbiParameters(parseAbiParameters("string, string, uint8[]"), [
                approveSignature,
                "ERC20_APPROVE",
                [signMetaRequestAndApprove, executeMetaRequestAndApprove],
              ]),
            },
            {
              actionType: 0,
              data: encodeAbiParameters(parseAbiParameters("bytes4, address"), [
                approveSelector,
                setup.stablecoin,
              ]),
            },
          ],
        ]),
        submitGas: 1_500_000n,
      };
    case 2:
      return {
        handler: "roleConfigBatchRequestAndApprove",
        target: setup.account,
        gasLimit: 2_000_000n,
        operationType: keccak256(toHex("ROLE_CONFIG_BATCH")),
        executionSelector: toFunctionSelector("executeRoleConfigBatch((uint8,bytes)[])"),
        executionParams: encodeAbiParameters(actionsParameters, [
          [
            { actionType: 4, data: grantApprove(ownerRole, signMetaRequestAndApprove) },
            { actionType: 4, data: grantApprove(broadcasterRole, executeMetaRequestAndApprove) },
          ],
        ]),
        submitGas: 3_000_000n,
      };
    case 3:
      return {
        handler: "requestAndApproveExecution",
        target: setup.stablecoin,
        gasLimit: 100_000n,
        operationType: keccak256(toHex("ERC20_APPROVE")),
        executionSelector: approveSelector,
        executionParams: encodeAbiParameters(parseAbiParameters("address, uint256"), [
          setup.operator,
          maxUint256,
        ]),
        submitGas: 1_000_000n,
      };
  }
}

const allSteps: ReadonlyArray<SetupStep> = [1, 2, 3];

export function remainingSetupSteps(signerNonce: bigint): Array<SetupStep> {
  return allSteps.slice(signerNonce >= 2n ? 2 : Number(signerNonce));
}

function handlerSelector(handler: Handler["name"]): Hex {
  const item = handlersAbi.find(
    (entry): entry is Handler => entry.type === "function" && entry.name === handler,
  );
  return toFunctionSelector(item!);
}

function messageFor(setup: AccountSetup, step: SetupStep, nonce: bigint) {
  const { handler, target, gasLimit, operationType, executionSelector, executionParams } = call(
    step,
    setup,
  );
  return {
    txRecord: {
      txId: 0n,
      params: {
        requester: setup.signer,
        target,
        value: 0n,
        gasLimit,
        operationType,
        executionSelector,
        executionParams,
      },
      payment: noPayment,
    },
    params: {
      chainId: BigInt(setup.chainId),
      nonce,
      handlerContract: setup.account,
      handlerSelector: handlerSelector(handler),
      action: signMetaRequestAndApprove,
      deadline: setup.deadline,
      maxGasPrice: 0n,
      signer: setup.signer,
    },
    data: concatHex([executionSelector, executionParams]),
  };
}

function typedData(setup: AccountSetup, step: SetupStep, nonce: bigint) {
  return {
    domain: {
      name: "Bloxchain",
      version: bloxchainVersion,
      chainId: setup.chainId,
      verifyingContract: setup.account,
    },
    types,
    primaryType: "MetaTransaction",
    message: messageFor(setup, step, nonce),
  } as const;
}

export type SetupMessage = {
  step: SetupStep;
  nonce: bigint;
  typedData: ReturnType<typeof typedData>;
};

export function setupMessages(setup: AccountSetup): Array<SetupMessage> {
  return remainingSetupSteps(setup.nonce).map((step, index) => {
    const nonce = setup.nonce + BigInt(index);
    return { step, nonce, typedData: typedData(setup, step, nonce) };
  });
}

export function setupSubmissions(
  setup: AccountSetup,
  signatures: ReadonlyArray<Hex>,
): Array<SetupSubmission> {
  return setupMessages(setup).map(({ step, nonce }, index) => {
    const { handler, submitGas } = call(step, setup);
    const message = messageFor(setup, step, nonce);
    return {
      step,
      to: setup.account,
      gas: submitGas,
      data: encodeFunctionData({
        abi: handlersAbi,
        functionName: handler,
        args: [
          {
            txRecord: {
              txId: 0n,
              releaseTime: 0n,
              status: 0,
              params: message.txRecord.params,
              message: `0x${"00".repeat(32)}`,
              resultHash: `0x${"00".repeat(32)}`,
              payment: noPayment,
            },
            params: message.params,
            message: `0x${"00".repeat(32)}`,
            signature: signatures[index] ?? "0x",
            data: message.data,
          },
        ],
      }),
    };
  });
}

export class SetupSignatureCountError extends TaggedError("SetupSignatureCountError")<{
  expected: number;
  received: number;
  message: string;
}> {
  constructor(args: { expected: number; received: number }) {
    super({
      ...args,
      message: `Setting up this Receiving Address needs ${args.expected} signatures, but ${args.received} arrived. Nothing was submitted. Sign the setup messages again.`,
    });
  }
}

export class WrongSetupSignerError extends TaggedError("WrongSetupSignerError")<{
  step: SetupStep;
  expected: Address;
  message: string;
}> {
  constructor(args: { step: SetupStep; expected: Address }) {
    super({
      ...args,
      message: `Setup message ${args.step} of 3 was not signed by ${args.expected}, the Agent's Signer. Nothing was submitted. Sign it with that wallet.`,
    });
  }
}

export type SetupSignatureError = SetupSignatureCountError | WrongSetupSignerError;

export async function checkSetupSignatures(
  setup: AccountSetup,
  signatures: ReadonlyArray<Hex>,
): Promise<Result<void, SetupSignatureError>> {
  const messages = setupMessages(setup);
  if (signatures.length !== messages.length) {
    return Result.err(
      new SetupSignatureCountError({ expected: messages.length, received: signatures.length }),
    );
  }
  for (const [index, { step, typedData }] of messages.entries()) {
    const recovered = await Result.tryPromise(() =>
      recoverTypedDataAddress({ ...typedData, signature: signatures[index] }),
    );
    if (recovered.isErr() || !isAddressEqual(recovered.value, setup.signer)) {
      return Result.err(new WrongSetupSignerError({ step, expected: setup.signer }));
    }
  }
  return Result.ok(undefined);
}
