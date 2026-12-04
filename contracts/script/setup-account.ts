import {
  EngineBlox,
  GUARD_CONTROLLER_FUNCTION_SELECTORS,
  GUARD_CONTROLLER_OPERATION_TYPES,
  GuardConfigActionType,
  GuardController,
  MetaTransactionSigner,
  RUNTIME_RBAC_FUNCTION_SELECTORS,
  RUNTIME_RBAC_OPERATION_TYPES,
  RoleConfigActionType,
  RuntimeRBAC,
  TxAction,
  createBitmapFromActions,
  encodeAddFunctionToRole,
  encodeAddTargetToWhitelist,
  encodeRegisterFunction,
  getBitValue,
  guardConfigBatchExecutionParams,
  metaTxDeadlineFor,
  roleConfigBatchExecutionParams,
  waitForTransactionAndAssertInner,
} from "@bloxchain/sdk";
import type { MetaTransaction } from "@bloxchain/sdk";
import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  http,
  isHex,
  keccak256,
  maxUint256,
  parseAbi,
  parseAbiParameters,
  toBytes,
  toFunctionSelector,
} from "viem";
import type { Address, Chain, Hex, PublicClient, WalletClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia as baseSepoliaChain } from "viem/chains";

process.loadEnvFile(new URL("../.env", import.meta.url));

const USDC = getAddress("0x036CbD53842c5426634e7929541eC2318f3dCF7e");
const SPENDER = getAddress("0x000000000000000000000000000000000000dEaD");
const GUARD_CONTROLLER_DEFINITIONS = getAddress("0xC3978841885f8C6f7B408B7264C63842d66D0b2C");
const RUNTIME_RBAC_DEFINITIONS = getAddress("0xeBF95EA80E5A5576f49b1458bAbbe5694E01C895");
const APPROVE_SIGNATURE = "approve(address,uint256)";
const APPROVE_SELECTOR = toFunctionSelector(APPROVE_SIGNATURE);
const MAX_TX_GAS = 2n ** 24n;

const factoryAbi = parseAbi([
  "function deploy(address signer, uint256 agentIndex) returns (address)",
  "function predict(address signer, uint256 agentIndex) view returns (address)",
]);

function env(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set in contracts/.env`);
  }
  return value;
}

function log(line: string): void {
  process.stdout.write(`${line}\n`);
}

const baseSepolia: Chain = baseSepoliaChain;
const rpcUrl = env("BASE_SEPOLIA_RPC_URL");
const factory = getAddress(env("FACTORY_ADDRESS"));
const agentIndex = BigInt(process.env.AGENT_INDEX ?? "0");
function privateKey(name: string): Hex {
  const value = env(name);
  if (!isHex(value)) {
    throw new Error(`${name} is not a 0x-prefixed hex string`);
  }
  return value;
}

const relayerAccount = privateKeyToAccount(privateKey("RELAYER_PRIVATE_KEY"));
const signerAccount = privateKeyToAccount(privateKey("SIGNER_PRIVATE_KEY"));

const client: PublicClient = createPublicClient({ chain: baseSepolia, transport: http(rpcUrl) });
const relayer: WalletClient = createWalletClient({
  account: relayerAccount,
  chain: baseSepolia,
  transport: http(rpcUrl),
});
const signer: WalletClient = createWalletClient({
  account: signerAccount,
  chain: baseSepolia,
  transport: http(rpcUrl),
});

async function deployReceivingAddress(): Promise<Address> {
  const account = await client.readContract({
    address: factory,
    abi: factoryAbi,
    functionName: "predict",
    args: [signerAccount.address, agentIndex],
  });
  log(`receiving address ${account}`);
  if ((await client.getCode({ address: account })) !== undefined) {
    log("already deployed");
    return account;
  }
  const hash = await relayer.sendTransaction({
    account: relayerAccount,
    chain: baseSepolia,
    to: factory,
    data: encodeFunctionData({
      abi: factoryAbi,
      functionName: "deploy",
      args: [signerAccount.address, agentIndex],
    }),
    gas: MAX_TX_GAS,
  });
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    throw new Error(`deploy reverted in ${hash}`);
  }
  log(`deploy ${hash} gasUsed ${receipt.gasUsed} (cap ${MAX_TX_GAS})`);
  return account;
}

type Call = {
  target: Address;
  gasLimit: bigint;
  operationType: Hex;
  executionSelector: Hex;
  executionParams: Hex;
};

async function sign(account: Address, handlerSelector: Hex, call: Call): Promise<MetaTransaction> {
  const reader = new GuardController(client, undefined, account, baseSepolia);
  const params = await reader.createMetaTxParams(
    account,
    handlerSelector,
    TxAction.SIGN_META_REQUEST_AND_APPROVE,
    await metaTxDeadlineFor(client, 3600),
    0n,
    signerAccount.address,
  );
  const metaTxSigner = new MetaTransactionSigner(client, signer, account, baseSepolia);
  const unsigned = await metaTxSigner.createUnsignedMetaTransactionForNew(
    { requester: signerAccount.address, value: 0n, ...call },
    params,
  );
  return metaTxSigner.signMetaTransactionWithWallet(unsigned);
}

async function confirm(label: string, account: Address, hash: Hex): Promise<void> {
  const receipt = await waitForTransactionAndAssertInner(client, hash, { address: account });
  log(`${label} ${hash} gasUsed ${receipt.gasUsed}`);
}

function grantApprove(role: Hex, action: TxAction): Hex {
  return encodeAddFunctionToRole(client, RUNTIME_RBAC_DEFINITIONS, role, {
    functionSelector: APPROVE_SELECTOR,
    grantedActionsBitmap: getBitValue(createBitmapFromActions([action])),
    handlerForSelectors: [APPROVE_SELECTOR],
  });
}

async function setUp(account: Address): Promise<void> {
  const guard = new GuardController(client, relayer, account, baseSepolia);
  const rbac = new RuntimeRBAC(client, relayer, account, baseSepolia);
  const options = { from: relayerAccount.address, simulationMode: "warn-only" as const };

  const guardBatch = await sign(
    account,
    GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_META_SELECTOR,
    {
      target: account,
      gasLimit: 1_000_000n,
      operationType: GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH,
      executionSelector: GUARD_CONTROLLER_FUNCTION_SELECTORS.GUARD_CONFIG_BATCH_EXECUTE_SELECTOR,
      executionParams: guardConfigBatchExecutionParams(client, GUARD_CONTROLLER_DEFINITIONS, [
        {
          actionType: GuardConfigActionType.REGISTER_FUNCTION,
          data: encodeRegisterFunction(
            client,
            GUARD_CONTROLLER_DEFINITIONS,
            APPROVE_SIGNATURE,
            "ERC20_APPROVE",
            [TxAction.SIGN_META_REQUEST_AND_APPROVE, TxAction.EXECUTE_META_REQUEST_AND_APPROVE],
          ),
        },
        {
          actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
          data: encodeAddTargetToWhitelist(
            client,
            GUARD_CONTROLLER_DEFINITIONS,
            APPROVE_SELECTOR,
            USDC,
          ),
        },
      ]),
    },
  );
  const guardResult = await guard.guardConfigBatchRequestAndApprove(guardBatch, {
    ...options,
    gas: 1_500_000n,
  });
  await confirm("1/3 guard config batch", account, guardResult.hash);

  const roleBatch = await sign(
    account,
    RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_META_SELECTOR,
    {
      target: account,
      gasLimit: 2_000_000n,
      operationType: RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH,
      executionSelector: RUNTIME_RBAC_FUNCTION_SELECTORS.ROLE_CONFIG_BATCH_EXECUTE_SELECTOR,
      executionParams: roleConfigBatchExecutionParams(client, RUNTIME_RBAC_DEFINITIONS, [
        {
          actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
          data: grantApprove(EngineBlox.OWNER_ROLE, TxAction.SIGN_META_REQUEST_AND_APPROVE),
        },
        {
          actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
          data: grantApprove(
            EngineBlox.BROADCASTER_ROLE,
            TxAction.EXECUTE_META_REQUEST_AND_APPROVE,
          ),
        },
      ]),
    },
  );
  const roleResult = await rbac.roleConfigBatchRequestAndApprove(roleBatch, {
    ...options,
    gas: 3_000_000n,
  });
  await confirm("2/3 role config batch", account, roleResult.hash);

  const approval = await sign(
    account,
    GUARD_CONTROLLER_FUNCTION_SELECTORS.REQUEST_AND_APPROVE_EXECUTION_SELECTOR,
    {
      target: USDC,
      gasLimit: 100_000n,
      operationType: keccak256(toBytes("ERC20_APPROVE")),
      executionSelector: APPROVE_SELECTOR,
      executionParams: encodeAbiParameters(parseAbiParameters("address, uint256"), [
        SPENDER,
        maxUint256,
      ]),
    },
  );
  const approvalResult = await guard.requestAndApproveExecution(approval, {
    ...options,
    gas: 1_000_000n,
  });
  await confirm("3/3 approve", account, approvalResult.hash);
}

function allowance(owner: Address): Promise<bigint> {
  return client.readContract({
    address: USDC,
    abi: erc20Abi,
    functionName: "allowance",
    args: [owner, SPENDER],
  });
}

const account = await deployReceivingAddress();
if ((await allowance(account)) === maxUint256) {
  log("already set up");
} else {
  await setUp(account);
}
const allowanceAfterSetup = await allowance(account);
if (allowanceAfterSetup !== maxUint256) {
  throw new Error(`allowance is ${allowanceAfterSetup}, expected the maximum`);
}
log(`allowance of ${SPENDER} on USDC is the maximum`);
