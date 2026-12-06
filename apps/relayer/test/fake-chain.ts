import { findChain } from "@hrld/core/environments";
import { predictReceivingAddress } from "@hrld/core/receiving-addresses";
import {
  hashWithdrawal,
  operatorAbi,
  swapMinimumOutput,
  TransferKind,
  transferKind,
} from "@hrld/core/withdrawals";
import {
  decodeAbiParameters,
  decodeFunctionData,
  encodeAbiParameters,
  encodeEventTopics,
  erc20Abi,
  getAddress,
  hashTypedData,
  isAddressEqual,
  keccak256,
  maxUint256,
  parseAbi,
  parseTransaction,
  recoverAddress,
  recoverTransactionAddress,
  toHex,
  zeroAddress,
} from "viem";
import type { Address, Hex, TransactionSerializedEIP1559 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { vi } from "vite-plus/test";
import { z } from "zod";

export const relayerKey = "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba";

export const relayer = privateKeyToAccount(relayerKey).address;

export const factory: Address = "0x2369d1384bb96C4955b8C9A79AcE1aE6b346dF36";

export const operator: Address = "0x6d0039b56aCdFE8ff648CB830B169dd270eAa1c3";

export const testnetRpcUrls = {
  84_532: "https://base-sepolia.rpc.test/",
  421_614: "https://arbitrum-sepolia.rpc.test/",
  5_042_002: "https://arc-testnet.rpc.test/",
};

export const mainnetRpcUrls = {
  8453: "https://base.rpc.test/",
  42_161: "https://arbitrum.rpc.test/",
  5042: "https://arc.rpc.test/",
  4663: "https://robinhood.rpc.test/",
  143: "https://monad.rpc.test/",
};

const rpcUrls = { ...testnetRpcUrls, ...mainnetRpcUrls };

const depositV3Abi = parseAbi([
  "function depositV3(address depositor, address recipient, address inputToken, address outputToken, uint256 inputAmount, uint256 outputAmount, uint256 destinationChainId, address exclusiveRelayer, uint32 quoteTimestamp, uint32 fillDeadline, uint32 exclusivityParameter, bytes message)",
]);

export type Deposit = {
  hash: Hex;
  originChainId: number;
  destinationChainId: number;
  account: Address;
  inputAmount: bigint;
  outputAmount: bigint;
  status: "pending" | "filled" | "refunded";
};

type Bridged = { inputAmount: bigint; outputAmount: bigint; destinationChainId: number };

const stablecoins = new Map<number, Address>([
  [8453, "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"],
  [42_161, "0xaf88d065e77c8cC2239327C5EDb3A432268e5831"],
  [5042, "0x3600000000000000000000000000000000000000"],
  [4663, "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168"],
  [143, "0x754704Bc059F8C67012fEd69BC8A327a5aafb603"],
  [84_532, "0x036CbD53842c5426634e7929541eC2318f3dCF7e"],
  [421_614, "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d"],
  [5_042_002, "0x3600000000000000000000000000000000000000"],
]);

const factoryAbi = parseAbi([
  "function deploy(address signer, uint256 agentIndex) returns (address)",
]);

const accountAbi = parseAbi([
  "struct TxParams { address requester; address target; uint256 value; uint256 gasLimit; bytes32 operationType; bytes4 executionSelector; bytes executionParams; }",
  "struct PaymentDetails { address recipient; uint256 nativeTokenAmount; address erc20TokenAddress; uint256 erc20TokenAmount; }",
  "struct TxRecord { uint256 txId; uint256 releaseTime; uint8 status; TxParams params; bytes32 message; bytes32 resultHash; PaymentDetails payment; }",
  "struct MetaTxParams { uint256 chainId; uint256 nonce; address handlerContract; bytes4 handlerSelector; uint8 action; uint256 deadline; uint256 maxGasPrice; address signer; }",
  "struct MetaTransaction { TxRecord txRecord; MetaTxParams params; bytes32 message; bytes signature; bytes data; }",
  "function guardConfigBatchRequestAndApprove(MetaTransaction metaTx) returns (uint256)",
  "function roleConfigBatchRequestAndApprove(MetaTransaction metaTx) returns (uint256)",
  "function requestAndApproveExecution(MetaTransaction metaTx) returns (uint256)",
  "struct FunctionPermission { bytes4 functionSelector; uint16 grantedActionsBitmap; bytes4[] handlerForSelectors; }",
  "function getSignerNonce(address signer) view returns (uint256)",
  "function getFunctionWhitelistTargets(bytes4 functionSelector) view returns (address[])",
  "function getActiveRolePermissions(bytes32 roleHash) view returns (FunctionPermission[])",
  "event TransactionEvent(uint256 indexed txId, bytes4 indexed functionHash, uint8 status, address indexed requester, address target, bytes32 operationType, bytes32 resultHash)",
]);

const approveSelector: Hex = "0x095ea7b3";

const ownerRole = keccak256(toHex("OWNER_ROLE"));

const broadcasterRole = keccak256(toHex("BROADCASTER_ROLE"));

type Step = 1 | 2 | 3;

function handlerStep(handler: string): Step | undefined {
  switch (handler) {
    case "guardConfigBatchRequestAndApprove":
      return 1;
    case "roleConfigBatchRequestAndApprove":
      return 2;
    case "requestAndApproveExecution":
      return 3;
    default:
      return undefined;
  }
}

type Account = {
  owner: Address;
  signerNonce: bigint;
  configured: Set<number>;
  allowance: bigint;
};

export type SentTransaction = {
  relayerNonce: number;
  kind: "deploy" | "setup" | "run";
  account: Address;
  step?: Step;
  signerNonce?: bigint;
  succeeded: boolean;
};

type RunOutcome =
  | {
      ok: true;
      account: Address;
      recipient: Address;
      amount: bigint;
      swapOutput: bigint | undefined;
      bridged: Bridged | undefined;
      withdrawalHash: Hex;
      index: bigint;
    }
  | { ok: false; error: string };

type Receipt = {
  status: boolean;
  logs: Array<{ address: Address; topics: Array<Hex>; data: Hex }>;
};

const rpcRequest = z.object({
  id: z.union([z.number(), z.string()]),
  method: z.string(),
  params: z.array(z.unknown()).default([]),
});

const callParams = z
  .tuple([z.object({ to: z.string(), data: z.string(), from: z.string().optional() })])
  .rest(z.unknown());

class RpcError extends Error {}

class RevertError extends RpcError {
  constructor(name: string) {
    super(`execution reverted: ${name}`);
  }
}

const relayerNonces = new Map<number, number>();

export class FakeChain {
  readonly sent: Array<SentTransaction> = [];
  readonly deposits: Array<Deposit> = [];
  readonly rejectedNonces: Array<number> = [];
  readonly firstRelayerNonce: number;
  readonly failingInnerCalls = new Set<Step>();
  revertingRuns = 0;
  droppingSends = 0;
  unreachable = false;
  holdReceipts = false;
  holdTransactions = false;
  #held: Array<TransactionSerializedEIP1559> = [];
  #queued = new Map<number, TransactionSerializedEIP1559>();
  #known = new Map<Hex, TransactionSerializedEIP1559>();
  #accounts = new Map<Address, Account>();
  #receipts = new Map<Hex, Receipt>();
  #balances = new Map<Address, bigint>();
  #nativeBalances = new Map<Address, bigint>();
  #tokens = new Map<Address, { symbol: string; decimals: number }>();
  #ran = new Set<string>();

  readonly chainId: number;

  constructor(chainId: number) {
    this.chainId = chainId;
    this.firstRelayerNonce = relayerNonces.get(chainId) ?? 0;
  }

  get relayerNonce(): number {
    return relayerNonces.get(this.chainId) ?? 0;
  }

  get stablecoin(): Address {
    return stablecoins.get(this.chainId)!;
  }

  isDeployed(account: Address): boolean {
    return this.#accounts.has(getAddress(account));
  }

  allowance(account: Address): bigint {
    return this.#accounts.get(getAddress(account))?.allowance ?? 0n;
  }

  deployDirectly(signer: Address, agentNumber: number): Address {
    const account = predictReceivingAddress({ factory, signer, agentNumber });
    this.#accounts.set(account, {
      owner: signer,
      signerNonce: 0n,
      configured: new Set(),
      allowance: 0n,
    });
    return account;
  }

  setUpDirectly(signer: Address, agentNumber: number): Address {
    const account = this.deployDirectly(signer, agentNumber);
    const state = this.#accounts.get(account)!;
    state.signerNonce = 3n;
    state.configured = new Set([1, 2]);
    state.allowance = maxUint256;
    return account;
  }

  fund(account: Address, amount: bigint): void {
    this.#balances.set(getAddress(account), this.balanceOf(account) + amount);
  }

  setBalance(account: Address, amount: bigint): void {
    this.#balances.set(getAddress(account), amount);
  }

  addToken(token: Address, metadata: { symbol: string; decimals: number }): void {
    this.#tokens.set(getAddress(token), metadata);
  }

  nativeBalanceOf(account: Address): bigint {
    return this.#nativeBalances.get(getAddress(account)) ?? 0n;
  }

  balanceOf(account: Address): bigint {
    return this.#balances.get(getAddress(account)) ?? 0n;
  }

  get runs(): Array<SentTransaction> {
    return this.sent.filter((transaction) => transaction.kind === "run");
  }

  useSignerNonce(account: Address): void {
    this.#accounts.get(getAddress(account))!.signerNonce += 1n;
  }

  handle(method: string, params: Array<unknown>) {
    if (this.unreachable) {
      throw new RpcError("The fake chain is unreachable.");
    }
    switch (method) {
      case "eth_chainId":
        return toHex(this.chainId);
      case "eth_blockNumber":
        return toHex(1000 + this.sent.length);
      case "eth_getBlockByNumber":
        return {
          number: toHex(1000 + this.sent.length),
          hash: keccak256(toHex(this.sent.length)),
          timestamp: toHex(Math.floor(Date.now() / 1000)),
          baseFeePerGas: toHex(1_000_000n),
          gasLimit: toHex(30_000_000n),
          gasUsed: "0x0",
          transactions: [],
        };
      case "eth_maxPriorityFeePerGas":
        return toHex(1000n);
      case "eth_getCode": {
        const address = z.string().parse(params[0]);
        return this.isDeployed(getAddress(address)) ? "0x363d3d373d3d3d363d73" : "0x";
      }
      case "eth_getTransactionCount":
        return toHex(params[1] === "pending" ? this.#pendingNonce : this.relayerNonce);
      case "eth_getTransactionByHash":
        return this.#transaction(z.string().parse(params[0]));
      case "eth_call":
        return this.#call(callParams.parse(params)[0]);
      case "eth_estimateGas": {
        const { to, data, from } = callParams.parse(params)[0];
        if (!isAddressEqual(getAddress(to), operator)) {
          throw new RpcError("The fake chain only estimates calls to the Operator contract.");
        }
        const outcome = this.#simulateRun(hex(data), from);
        if (!outcome.ok) {
          throw new RevertError(outcome.error);
        }
        return toHex(120_000);
      }
      case "eth_sendRawTransaction":
        return this.#sendRaw(z.string().parse(params[0]));
      case "eth_getTransactionReceipt":
        return this.#receipt(z.string().parse(params[0]));
      default:
        throw new RpcError(`The fake chain doesn't support ${method}.`);
    }
  }

  #call({ to, data, from }: { to: string; data: string; from?: string }): Hex {
    const token = this.#tokens.get(getAddress(to));
    if (token) {
      const call = decodeFunctionData({ abi: erc20Abi, data: hex(data) });
      if (call.functionName === "decimals") {
        return encodeAbiParameters([{ type: "uint8" }], [token.decimals]);
      }
      if (call.functionName === "symbol") {
        return encodeAbiParameters([{ type: "string" }], [token.symbol]);
      }
      throw new RpcError(`The fake token doesn't support ${call.functionName}.`);
    }
    if (isAddressEqual(getAddress(to), this.stablecoin)) {
      const call = decodeFunctionData({ abi: erc20Abi, data: hex(data) });
      if (call.functionName === "balanceOf") {
        return encodeAbiParameters([{ type: "uint256" }], [this.balanceOf(call.args[0])]);
      }
      if (call.functionName !== "allowance") {
        throw new RpcError(`The fake stablecoin doesn't support ${call.functionName}.`);
      }
      const [owner, spender] = call.args;
      const allowance = isAddressEqual(spender, operator) ? this.allowance(owner) : 0n;
      return encodeAbiParameters([{ type: "uint256" }], [allowance]);
    }
    const account = this.#accounts.get(getAddress(to));
    if (!account) {
      return "0x";
    }
    if (!from || !isAddressEqual(getAddress(from), relayer)) {
      throw new RpcError("execution reverted: NoPermission");
    }
    const call = decodeFunctionData({ abi: accountAbi, data: hex(data) });
    switch (call.functionName) {
      case "getSignerNonce": {
        const nonce = isAddressEqual(call.args[0], account.owner) ? account.signerNonce : 0n;
        return encodeAbiParameters([{ type: "uint256" }], [nonce]);
      }
      case "getFunctionWhitelistTargets": {
        const targets =
          account.configured.has(1) && call.args[0] === approveSelector ? [this.stablecoin] : [];
        return encodeAbiParameters([{ type: "address[]" }], [targets]);
      }
      case "getActiveRolePermissions": {
        const bitmap =
          call.args[0] === ownerRole ? 1 << 3 : call.args[0] === broadcasterRole ? 1 << 6 : 0;
        const permissions =
          account.configured.has(2) && bitmap !== 0
            ? [
                {
                  functionSelector: approveSelector,
                  grantedActionsBitmap: bitmap,
                  handlerForSelectors: [approveSelector],
                },
              ]
            : [];
        return encodeAbiParameters(
          [
            {
              type: "tuple[]",
              components: [
                { name: "functionSelector", type: "bytes4" },
                { name: "grantedActionsBitmap", type: "uint16" },
                { name: "handlerForSelectors", type: "bytes4[]" },
              ],
            },
          ],
          [permissions],
        );
      }
      default:
        throw new RpcError(`The fake account doesn't support calling ${call.functionName}.`);
    }
  }

  async #sendRaw(raw: string): Promise<Hex> {
    if (!raw.startsWith("0x02")) {
      throw new RpcError("The fake chain only takes EIP-1559 transactions.");
    }
    const serializedTransaction: TransactionSerializedEIP1559 = `0x02${hex(raw).slice(4)}`;
    const transaction = parseTransaction(serializedTransaction);
    if (transaction.chainId !== this.chainId) {
      throw new RpcError("invalid chain id");
    }
    const nonce = transaction.nonce ?? -1;
    if (nonce < this.#pendingNonce) {
      this.rejectedNonces.push(nonce);
      throw new RpcError(`nonce too low: next nonce ${this.#pendingNonce}, tx nonce ${nonce}`);
    }
    const hash = keccak256(serializedTransaction);
    if (this.droppingSends > 0) {
      this.droppingSends -= 1;
      return hash;
    }
    this.#known.set(hash, serializedTransaction);
    this.#queued.set(nonce, serializedTransaction);
    await this.#promoteQueued();
    return hash;
  }

  get #pendingNonce(): number {
    return this.relayerNonce + this.#held.length;
  }

  async #promoteQueued(): Promise<void> {
    let next = this.#queued.get(this.#pendingNonce);
    while (next) {
      this.#queued.delete(this.#pendingNonce);
      if (this.holdTransactions) {
        this.#held.push(next);
      } else {
        await this.#mine(next);
      }
      next = this.#queued.get(this.#pendingNonce);
    }
  }

  async mineHeldTransactions(): Promise<void> {
    this.holdTransactions = false;
    for (const serializedTransaction of this.#held.splice(0)) {
      await this.#mine(serializedTransaction);
    }
    await this.#promoteQueued();
  }

  async #mine(serializedTransaction: TransactionSerializedEIP1559): Promise<void> {
    const transaction = parseTransaction(serializedTransaction);
    const from = await recoverTransactionAddress({ serializedTransaction });
    const relayerNonce = this.relayerNonce;
    relayerNonces.set(this.chainId, relayerNonce + 1);
    const hash = keccak256(serializedTransaction);
    const to = getAddress(transaction.to ?? zeroAddress);
    const data = transaction.data ?? "0x";
    if (isAddressEqual(to, factory)) {
      const { args } = decodeFunctionData({ abi: factoryAbi, data });
      const [signer, agentNumber] = args;
      const account = predictReceivingAddress({
        factory,
        signer,
        agentNumber: Number(agentNumber),
      });
      const succeeded = !this.isDeployed(account);
      if (succeeded) {
        this.deployDirectly(signer, Number(agentNumber));
      }
      this.sent.push({ relayerNonce, kind: "deploy", account, succeeded });
      this.#receipts.set(hash, { status: succeeded, logs: [] });
      return;
    }
    if (isAddressEqual(to, operator)) {
      const receipt = await this.#runOperator(data, from, relayerNonce, hash);
      this.#receipts.set(hash, receipt);
      return;
    }
    const receipt = await this.#runMetaTransaction(to, from, data, relayerNonce);
    this.#receipts.set(hash, receipt);
  }

  async #runMetaTransaction(
    to: Address,
    from: Address,
    data: Hex,
    relayerNonce: number,
  ): Promise<Receipt> {
    const account = this.#accounts.get(to);
    const decoded = decodeFunctionData({ abi: accountAbi, data });
    const step = handlerStep(decoded.functionName);
    if (
      !account ||
      step === undefined ||
      (decoded.functionName !== "guardConfigBatchRequestAndApprove" &&
        decoded.functionName !== "roleConfigBatchRequestAndApprove" &&
        decoded.functionName !== "requestAndApproveExecution")
    ) {
      this.sent.push({ relayerNonce, kind: "setup", account: to, succeeded: false });
      return { status: false, logs: [] };
    }
    const [metaTx] = decoded.args;
    const digest = hashTypedData({
      domain: { name: "Bloxchain", version: "1.1.0", chainId: this.chainId, verifyingContract: to },
      types: {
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
      },
      primaryType: "MetaTransaction",
      message: {
        txRecord: {
          txId: metaTx.txRecord.txId,
          params: metaTx.txRecord.params,
          payment: metaTx.txRecord.payment,
        },
        params: metaTx.params,
        data: metaTx.data,
      },
    });
    const signer = await recoverAddress({ hash: digest, signature: metaTx.signature }).catch(
      () => zeroAddress,
    );
    const valid =
      isAddressEqual(from, relayer) &&
      metaTx.params.chainId === BigInt(this.chainId) &&
      isAddressEqual(metaTx.params.handlerContract, to) &&
      metaTx.params.nonce === account.signerNonce &&
      isAddressEqual(metaTx.params.signer, account.owner) &&
      isAddressEqual(signer, account.owner) &&
      metaTx.params.deadline > BigInt(Math.floor(Date.now() / 1000));
    this.sent.push({
      relayerNonce,
      kind: "setup",
      account: to,
      step,
      signerNonce: metaTx.params.nonce,
      succeeded: valid,
    });
    if (!valid) {
      return { status: false, logs: [] };
    }
    account.signerNonce += 1n;
    const innerSucceeded =
      !this.failingInnerCalls.delete(step) &&
      (step === 3 ? account.configured.has(1) && account.configured.has(2) : true);
    if (innerSucceeded && step !== 3) {
      account.configured.add(step);
    } else if (innerSucceeded) {
      account.allowance = maxUint256;
    }
    return {
      status: true,
      logs: [
        {
          address: to,
          topics: encodeEventTopics({
            abi: accountAbi,
            eventName: "TransactionEvent",
            args: {
              txId: account.signerNonce,
              functionHash: "0x00000000",
              requester: account.owner,
            },
          }).filter((topic): topic is Hex => typeof topic === "string"),
          data: encodeAbiParameters(
            [{ type: "uint8" }, { type: "address" }, { type: "bytes32" }, { type: "bytes32" }],
            [
              innerSucceeded ? 5 : 6,
              metaTx.txRecord.params.target,
              metaTx.txRecord.params.operationType,
              `0x${"00".repeat(32)}`,
            ],
          ),
        },
      ],
    };
  }

  async #runOperator(data: Hex, from: Address, relayerNonce: number, hash: Hex): Promise<Receipt> {
    const outcome = await this.#checkRun(data, from);
    const reverts = outcome.ok && this.revertingRuns > 0;
    if (reverts) {
      this.revertingRuns -= 1;
    }
    const account = outcome.ok ? outcome.account : zeroAddress;
    if (!outcome.ok || reverts) {
      this.sent.push({ relayerNonce, kind: "run", account, succeeded: false });
      return { status: false, logs: [] };
    }
    this.#ran.add(`${outcome.withdrawalHash}:${outcome.index}`);
    this.#balances.set(outcome.account, this.balanceOf(outcome.account) - outcome.amount);
    if (outcome.bridged) {
      this.deposits.push({
        hash,
        originChainId: this.chainId,
        account: outcome.account,
        status: "pending",
        ...outcome.bridged,
      });
    } else if (outcome.swapOutput === undefined) {
      this.fund(outcome.recipient, outcome.amount);
    } else {
      this.#nativeBalances.set(
        outcome.recipient,
        this.nativeBalanceOf(outcome.recipient) + outcome.swapOutput,
      );
    }
    this.sent.push({ relayerNonce, kind: "run", account, succeeded: true });
    return {
      status: true,
      logs: [
        {
          address: operator,
          topics: encodeEventTopics({
            abi: operatorAbi,
            eventName: "TransferRan",
            args: {
              withdrawalHash: outcome.withdrawalHash,
              index: outcome.index,
              account: outcome.account,
            },
          }).filter((topic): topic is Hex => typeof topic === "string"),
          data: encodeAbiParameters([{ type: "uint256" }], [outcome.amount]),
        },
      ],
    };
  }

  #simulateRun(data: Hex, from: string | undefined): RunOutcome {
    const { args } = decodeFunctionData({ abi: operatorAbi, data });
    if (args.length !== 4) {
      return { ok: false, error: "not a run call" };
    }
    const [withdrawal, index, route] = args;
    const account = this.#accounts.get(getAddress(withdrawal.account));
    const transfer = withdrawal.transfers[Number(index)];
    if (!account || !transfer) {
      return { ok: false, error: "execution reverted" };
    }
    if (!from || !isAddressEqual(getAddress(from), relayer)) {
      return { ok: false, error: "the fake chain only simulates the Relayer's calls" };
    }
    const withdrawalHash = hashWithdrawal(
      {
        ...withdrawal,
        transfers: withdrawal.transfers.map((signed) => ({ ...signed, kind: kindOf(signed.kind) })),
      },
      operator,
    );
    if (BigInt(Math.floor(Date.now() / 1000)) > withdrawal.deadline) {
      return { ok: false, error: "Expired" };
    }
    if (transfer.chainId !== BigInt(this.chainId)) {
      return { ok: false, error: "WrongChain" };
    }
    if (this.#ran.has(`${withdrawalHash}:${index}`)) {
      return { ok: false, error: "AlreadyRun" };
    }
    const balance = this.balanceOf(withdrawal.account);
    const available = transfer.maxAmount < balance ? transfer.maxAmount : balance;
    if (available === 0n) {
      return { ok: false, error: "NothingToPull" };
    }
    if (!isAddressEqual(transfer.token, this.stablecoin) || account.allowance < available) {
      return { ok: false, error: "ERC20InsufficientAllowance" };
    }
    const bridged =
      transfer.kind === TransferKind.BRIDGE
        ? this.#fakeBridge(route, withdrawal, available, transfer.minPrice)
        : undefined;
    if (typeof bridged === "string") {
      return { ok: false, error: bridged };
    }
    const amount = bridged?.inputAmount ?? available;
    const swapOutput =
      transfer.kind === TransferKind.SWAP ? this.#fakeSwap(route, amount, transfer.minPrice) : 0n;
    if (typeof swapOutput === "string") {
      return { ok: false, error: swapOutput };
    }
    return {
      ok: true,
      account: getAddress(withdrawal.account),
      recipient: getAddress(withdrawal.recipient),
      amount,
      swapOutput: transfer.kind === TransferKind.SWAP ? swapOutput : undefined,
      bridged,
      withdrawalHash,
      index,
    };
  }

  #fakeBridge(
    route: Hex,
    withdrawal: { account: Address; destinationChainId: bigint },
    available: bigint,
    minPrice: bigint,
  ): Bridged | string {
    const pool = findChain({ chainId: this.chainId })?.chain.spokePool;
    if (route.length < 2 + 64 * 3) {
      return "MalformedBridge";
    }
    const [target, data] = decodeAbiParameters([{ type: "address" }, { type: "bytes" }], route);
    if (!pool || !isAddressEqual(target, pool)) {
      return `UnpinnedTarget(${target})`;
    }
    const call = decodeFunctionData({ abi: depositV3Abi, data });
    const [depositor, recipient, inputToken, outputToken, inputAmount, outputAmount, destination] =
      call.args;
    const expectedOutput = stablecoins.get(Number(destination));
    if (!isAddressEqual(depositor, withdrawal.account)) {
      return `WrongRefundAddress(${depositor})`;
    }
    if (!isAddressEqual(recipient, withdrawal.account)) {
      return `WrongBridgeRecipient(${recipient})`;
    }
    if (destination !== withdrawal.destinationChainId || Number(destination) === this.chainId) {
      return `WrongBridgeDestination(${destination})`;
    }
    if (!isAddressEqual(inputToken, this.stablecoin)) {
      return `WrongBridgeToken(${inputToken})`;
    }
    if (!expectedOutput || !isAddressEqual(outputToken, expectedOutput)) {
      return `WrongBridgeToken(${outputToken})`;
    }
    if (inputAmount > available) {
      return `BridgeAmountTooLarge(${inputAmount}, ${available})`;
    }
    const minimum = swapMinimumOutput({ amountIn: inputAmount, minPrice, decimalsIn: 6 });
    if (outputAmount < minimum) {
      return `BelowMinPrice(${outputAmount}, ${minimum})`;
    }
    return { inputAmount, outputAmount, destinationChainId: Number(destination) };
  }

  #fakeSwap(route: Hex, amount: bigint, minPrice: bigint): bigint | string {
    const chain = findChain({ chainId: this.chainId })?.chain;
    const router = chain?.universalRouter;
    if (route.length < 2 + 64 * 3) {
      return "execution reverted";
    }
    const [target, data] = decodeAbiParameters([{ type: "address" }, { type: "bytes" }], route);
    if (!router || !isAddressEqual(target, router)) {
      return `UnpinnedTarget(${target})`;
    }
    const [output] = decodeAbiParameters([{ type: "uint256" }], data);
    const minimum = swapMinimumOutput({
      amountIn: amount,
      minPrice,
      decimalsIn: chain?.token.decimals ?? 6,
    });
    return output < minimum ? `BelowMinPrice(${output}, ${minimum})` : output;
  }

  async #checkRun(data: Hex, from: string | undefined): Promise<RunOutcome> {
    const outcome = this.#simulateRun(data, from);
    if (!outcome.ok) {
      return outcome;
    }
    const { args } = decodeFunctionData({ abi: operatorAbi, data });
    if (args.length !== 4) {
      return { ok: false, error: "not a run call" };
    }
    const [withdrawal, , , signature] = args;
    const owner = this.#accounts.get(outcome.account)?.owner ?? zeroAddress;
    const signedBy = await recoverAddress({
      hash: outcome.withdrawalHash,
      signature,
    }).catch(() => zeroAddress);
    return isAddressEqual(signedBy, owner) && withdrawal.transfers.length > 0
      ? outcome
      : { ok: false, error: "WrongSigner" };
  }

  #transaction(hash: string) {
    const serializedTransaction = this.#known.get(hex(hash));
    if (!serializedTransaction) {
      return null;
    }
    const transaction = parseTransaction(serializedTransaction);
    const mined = this.#receipts.has(hex(hash));
    return {
      hash,
      type: "0x2",
      chainId: toHex(this.chainId),
      nonce: toHex(transaction.nonce ?? 0),
      from: relayer,
      to: transaction.to ?? null,
      input: transaction.data ?? "0x",
      value: "0x0",
      gas: toHex(transaction.gas ?? 0n),
      maxFeePerGas: toHex(transaction.maxFeePerGas ?? 0n),
      maxPriorityFeePerGas: toHex(transaction.maxPriorityFeePerGas ?? 0n),
      accessList: [],
      blockHash: mined ? keccak256(hex(hash)) : null,
      blockNumber: mined ? toHex(1000) : null,
      transactionIndex: mined ? "0x0" : null,
      v: "0x0",
      r: "0x0",
      s: "0x0",
    };
  }

  #receipt(hash: string) {
    const receipt = this.#receipts.get(hex(hash));
    if (!receipt || this.holdReceipts) {
      return null;
    }
    return {
      transactionHash: hash,
      transactionIndex: "0x0",
      blockHash: keccak256(hex(hash)),
      blockNumber: toHex(1000),
      from: relayer,
      to: null,
      cumulativeGasUsed: "0x1",
      gasUsed: "0x1",
      effectiveGasPrice: "0x1",
      contractAddress: null,
      logs: receipt.logs.map((log, index) => ({
        ...log,
        logIndex: toHex(index),
        blockHash: keccak256(hex(hash)),
        blockNumber: toHex(1000),
        transactionHash: hash,
        transactionIndex: "0x0",
        removed: false,
      })),
      logsBloom: `0x${"00".repeat(256)}`,
      status: receipt.status ? "0x1" : "0x0",
      type: "0x2",
    };
  }
}

function kindOf(value: number): TransferKind {
  return transferKind(value) ?? TransferKind.BRIDGE;
}

function hex(value: string): Hex {
  if (!/^0x[0-9a-fA-F]*$/.test(value)) {
    throw new RpcError(`${value} is not hex`);
  }
  return `0x${value.slice(2)}`;
}

export function fakeChains(): Record<number, FakeChain> {
  const chains = Object.fromEntries(
    Object.keys(rpcUrls).map((chainId) => [chainId, new FakeChain(Number(chainId))]),
  );
  const byUrl = new Map(Object.entries(rpcUrls).map(([chainId, url]) => [url, chains[chainId]]));
  const previous = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const chain = byUrl.get(request.url);
    if (!chain) {
      return previous(input, init);
    }
    const { id, method, params } = rpcRequest.parse(await request.json());
    try {
      return Response.json({ jsonrpc: "2.0", id, result: await chain.handle(method, params) });
    } catch (error) {
      if (!(error instanceof RpcError)) {
        throw error;
      }
      return Response.json({
        jsonrpc: "2.0",
        id,
        error: {
          code: error instanceof RevertError ? 3 : -32_000,
          message: error.message,
        },
      });
    }
  });
  return chains;
}
