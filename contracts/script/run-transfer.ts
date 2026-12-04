import { TransferKind, buildWithdrawal, withdrawalTypedData } from "@hrld/core/withdrawals";
import {
  createPublicClient,
  createWalletClient,
  erc20Abi,
  getAddress,
  http,
  isHex,
  parseAbi,
} from "viem";
import type { Chain, Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia as baseSepoliaChain, mainnet } from "viem/chains";

process.loadEnvFile(new URL("../.env", import.meta.url));

const USDC = getAddress("0x036CbD53842c5426634e7929541eC2318f3dCF7e");

const factoryAbi = parseAbi([
  "function predict(address signer, uint256 agentIndex) view returns (address)",
]);
const operatorAbi = parseAbi([
  "struct Transfer { uint256 chainId; uint8 kind; address token; uint256 maxAmount; uint256 minPrice; }",
  "struct Withdrawal { address account; uint256 nonce; uint256 deadline; uint256 destinationChainId; address destinationToken; address recipient; Transfer[] transfers; }",
  "function run(Withdrawal withdrawal, uint256 index, bytes route, bytes signature)",
  "event TransferRan(bytes32 indexed withdrawalHash, uint256 indexed index, address indexed account, uint256 amount)",
]);

function env(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set in contracts/.env`);
  }
  return value;
}

function privateKey(name: string): Hex {
  const value = env(name);
  if (!isHex(value)) {
    throw new Error(`${name} is not a 0x-prefixed hex string`);
  }
  return value;
}

function log(line: string): void {
  process.stdout.write(`${line}\n`);
}

const baseSepolia: Chain = baseSepoliaChain;
const rpcUrl = env("BASE_SEPOLIA_RPC_URL");
const factory = getAddress(env("FACTORY_ADDRESS"));
const operator = getAddress(env("OPERATOR_ADDRESS"));
const agentIndex = BigInt(process.env.AGENT_INDEX ?? "0");
const relayerAccount = privateKeyToAccount(privateKey("RELAYER_PRIVATE_KEY"));
const signerAccount = privateKeyToAccount(privateKey("SIGNER_PRIVATE_KEY"));

const publicClient = createPublicClient({ chain: baseSepolia, transport: http(rpcUrl) });
const relayer = createWalletClient({
  account: relayerAccount,
  chain: baseSepolia,
  transport: http(rpcUrl),
});
const signerOnMainnet = createWalletClient({
  account: signerAccount,
  chain: mainnet,
  transport: http(),
});

function balanceOf(owner: Hex): Promise<bigint> {
  return publicClient.readContract({
    address: USDC,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [owner],
  });
}

const account = await publicClient.readContract({
  address: factory,
  abi: factoryAbi,
  functionName: "predict",
  args: [signerAccount.address, agentIndex],
});
const amount = await balanceOf(account);
log(`receiving address ${account} holds ${amount} USDC units`);
if (amount === 0n) {
  throw new Error("the Receiving Address holds no USDC to withdraw");
}

const withdrawal = buildWithdrawal({
  account,
  nonce: BigInt(Date.now()),
  builtAt: new Date(),
  destinationChainId: BigInt(baseSepolia.id),
  destinationToken: USDC,
  recipient: signerAccount.address,
  transfers: [
    {
      chainId: BigInt(baseSepolia.id),
      kind: TransferKind.TRANSFER,
      token: USDC,
      maxAmount: amount,
      minPrice: 0n,
    },
  ],
});

const signature = await signerOnMainnet.signTypedData(
  withdrawalTypedData(withdrawal, operator),
);
log(`Approval signed by ${signerAccount.address} on chain ${mainnet.id}`);

const recipientBefore = await balanceOf(withdrawal.recipient);
const hash = await relayer.writeContract({
  address: operator,
  abi: operatorAbi,
  functionName: "run",
  args: [withdrawal, 0n, "0x", signature],
});
const receipt = await publicClient.waitForTransactionReceipt({ hash });
if (receipt.status !== "success") {
  throw new Error(`run reverted in ${hash}`);
}
const received = (await balanceOf(withdrawal.recipient)) - recipientBefore;
log(`run ${hash} gasUsed ${receipt.gasUsed} on chain ${baseSepolia.id}`);
log(`recipient ${withdrawal.recipient} received ${received} USDC units`);
if (received !== amount) {
  throw new Error(`expected the recipient to receive ${amount}, got ${received}`);
}
