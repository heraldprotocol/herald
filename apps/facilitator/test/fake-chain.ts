import { chains } from "@hrld/core/environments";
import type { Chain } from "@hrld/core/environments";
import {
  decodeFunctionData,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionResult,
  getAddress,
  isAddressEqual,
  keccak256,
  numberToHex,
  parseAbi,
  parseGwei,
  parseTransaction,
  recoverTransactionAddress,
  recoverTypedDataAddress,
  serializeSignature,
} from "viem";
import type { Address, Hex } from "viem";
import { vi } from "vite-plus/test";

const tokenAbi = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
  "function authorizationState(address authorizer, bytes32 nonce) view returns (bool)",
  "function name() view returns (string)",
  "function version() view returns (string)",
  "function decimals() view returns (uint8)",
  "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)",
  "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, bytes signature)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
  "event AuthorizationUsed(address indexed authorizer, bytes32 indexed nonce)",
]);

type Eip712Domain = { name: string; version: string };

const eip712Domains = new Map<number, Eip712Domain>([
  [8453, { name: "USD Coin", version: "2" }],
  [42_161, { name: "USD Coin", version: "2" }],
  [5042, { name: "USDC", version: "2" }],
  [4663, { name: "Global Dollar", version: "1" }],
  [143, { name: "USDC", version: "2" }],
  [84_532, { name: "USDC", version: "2" }],
  [421_614, { name: "USD Coin", version: "2" }],
  [5_042_002, { name: "USDC", version: "2" }],
]);

const rpcSlugs = new Map<number, string>([
  [8453, "base"],
  [42_161, "arbitrum"],
  [5042, "arc"],
  [4663, "robinhood"],
  [143, "monad"],
  [84_532, "base-sepolia"],
  [421_614, "arbitrum-sepolia"],
  [5_042_002, "arc-testnet"],
]);

export type SentTransaction = {
  hash: Hex;
  from: Address;
  to: Address | undefined;
  nonce: number;
  gas: bigint;
  maxFeePerGas: bigint;
};

type Log = { address: Address; topics: Array<Hex>; data: Hex };

type Receipt = {
  from: Address;
  to: Address | undefined;
  blockNumber: bigint;
  status: boolean;
  logs: Array<Log>;
};

type RpcFailure = { code: number; message: string; data?: Hex };

type RpcAnswer = { result: Json } | { error: RpcFailure };

type Json = string | number | boolean | null | Array<Json> | { [key: string]: Json };

type TokenOutcome = { output: Hex } | { revert: string };

type Authorization = {
  from: Address;
  to: Address;
  value: bigint;
  validAfter: bigint;
  validBefore: bigint;
  nonce: Hex;
};

function ok(result: Json): RpcAnswer {
  return { result };
}

function failure(code: number, message: string, data?: Hex): RpcAnswer {
  return { error: { code, message, data } };
}

export class FakeChain {
  readonly sent: Array<SentTransaction> = [];
  readonly refusedSends: Array<string> = [];
  readonly chain: Chain;
  readonly domain: Eip712Domain;
  readonly rpcUrl: string;
  baseFeePerGas = parseGwei("0.01");
  maxPriorityFeePerGas = parseGwei("0.001");
  droppingSends = 0;
  onReceiptMiss: (() => void) | undefined = undefined;
  #blockNumber = 1000n;
  #balances = new Map<string, bigint>();
  #usedAuthorizations = new Set<string>();
  #nonces = new Map<string, number>();
  #receipts = new Map<Hex, Receipt>();

  constructor(chain: Chain) {
    this.chain = chain;
    this.domain = eip712Domains.get(chain.chainId)!;
    this.rpcUrl = `https://rpc.${rpcSlugs.get(chain.chainId)!}.test`;
  }

  fund(account: Address, amount: bigint): void {
    this.#balances.set(account.toLowerCase(), this.balanceOf(account) + amount);
  }

  balanceOf(account: Address): bigint {
    return this.#balances.get(account.toLowerCase()) ?? 0n;
  }

  useNonces(account: Address, count: number): void {
    const key = account.toLowerCase();
    this.#nonces.set(key, (this.#nonces.get(key) ?? 0) + count);
  }

  minedTransactions(): Array<SentTransaction> {
    return this.sent.filter(({ hash }) => this.#receipts.has(hash));
  }

  async handle(method: string, params: Array<unknown>): Promise<RpcAnswer> {
    switch (method) {
      case "eth_chainId":
        return ok(numberToHex(this.chain.chainId));
      case "eth_blockNumber":
        return ok(numberToHex(this.#blockNumber));
      case "eth_getBlockByNumber":
        return ok(this.#block());
      case "eth_maxPriorityFeePerGas":
        return ok(numberToHex(this.maxPriorityFeePerGas));
      case "eth_gasPrice":
        return ok(numberToHex(this.baseFeePerGas + this.maxPriorityFeePerGas));
      case "eth_estimateGas":
        return ok(numberToHex(90_000));
      case "eth_getTransactionCount":
        return ok(numberToHex(this.#nonces.get(String(params[0]).toLowerCase()) ?? 0));
      case "eth_getCode":
        return ok(this.#isToken(String(params[0])) ? "0x6080" : "0x");
      case "eth_call":
        return this.#call(params[0]);
      case "eth_sendRawTransaction":
        return this.#sendRaw(String(params[0]));
      case "eth_getTransactionReceipt":
        return ok(this.#receipt(String(params[0])));
      case "eth_getTransactionByHash":
        return ok(null);
      default:
        return failure(-32_601, `The fake chain does not implement ${method}.`);
    }
  }

  #isToken(address: string): boolean {
    return address.toLowerCase() === this.chain.token.address.toLowerCase();
  }

  #block(): Json {
    return {
      number: numberToHex(this.#blockNumber),
      hash: keccak256(numberToHex(this.#blockNumber)),
      parentHash: keccak256(numberToHex(this.#blockNumber - 1n)),
      timestamp: numberToHex(Math.floor(Date.now() / 1000)),
      baseFeePerGas: numberToHex(this.baseFeePerGas),
      gasLimit: numberToHex(30_000_000),
      gasUsed: "0x0",
      transactions: [],
    };
  }

  async #call(request: unknown): Promise<RpcAnswer> {
    const { to, data } = callRequest(request);
    if (!to || !this.#isToken(to)) {
      return ok("0x");
    }
    const outcome = await this.#token(data, undefined);
    return "output" in outcome
      ? ok(outcome.output)
      : failure(3, `execution reverted: ${outcome.revert}`, revertData(outcome.revert));
  }

  async #token(data: Hex, execute: { logs: Array<Log> } | undefined): Promise<TokenOutcome> {
    const call = decodeFunctionData({ abi: tokenAbi, data });
    switch (call.functionName) {
      case "balanceOf":
        return {
          output: encodeFunctionResult({
            abi: tokenAbi,
            functionName: "balanceOf",
            result: this.balanceOf(call.args[0]),
          }),
        };
      case "authorizationState":
        return {
          output: encodeFunctionResult({
            abi: tokenAbi,
            functionName: "authorizationState",
            result: this.#usedAuthorizations.has(authorizationKey(call.args[0], call.args[1])),
          }),
        };
      case "name":
        return {
          output: encodeFunctionResult({
            abi: tokenAbi,
            functionName: "name",
            result: this.domain.name,
          }),
        };
      case "version":
        return {
          output: encodeFunctionResult({
            abi: tokenAbi,
            functionName: "version",
            result: this.domain.version,
          }),
        };
      case "decimals":
        return {
          output: encodeFunctionResult({ abi: tokenAbi, functionName: "decimals", result: 6 }),
        };
      case "transferWithAuthorization": {
        const [from, to, value, validAfter, validBefore, nonce] = call.args;
        const signature =
          call.args.length === 9
            ? serializeSignature({ v: BigInt(call.args[6]), r: call.args[7], s: call.args[8] })
            : call.args[6];
        const authorization = { from, to, value, validAfter, validBefore, nonce };
        const refused = await this.#refusal(authorization, signature);
        if (refused) {
          return { revert: refused };
        }
        if (execute) {
          this.#transfer(authorization, execute.logs);
        }
        return { output: "0x" };
      }
    }
  }

  async #refusal(authorization: Authorization, signature: Hex): Promise<string | undefined> {
    const now = BigInt(Math.floor(Date.now() / 1000));
    if (now <= authorization.validAfter) {
      return "FiatTokenV2: authorization is not yet valid";
    }
    if (now >= authorization.validBefore) {
      return "FiatTokenV2: authorization is expired";
    }
    if (this.#usedAuthorizations.has(authorizationKey(authorization.from, authorization.nonce))) {
      return "FiatTokenV2: authorization is used or canceled";
    }
    const signer = await recoverTypedDataAddress({
      domain: {
        ...this.domain,
        chainId: this.chain.chainId,
        verifyingContract: this.chain.token.address,
      },
      types: {
        TransferWithAuthorization: [
          { name: "from", type: "address" },
          { name: "to", type: "address" },
          { name: "value", type: "uint256" },
          { name: "validAfter", type: "uint256" },
          { name: "validBefore", type: "uint256" },
          { name: "nonce", type: "bytes32" },
        ],
      },
      primaryType: "TransferWithAuthorization",
      message: authorization,
      signature,
    }).catch(() => undefined);
    if (signer === undefined || !isAddressEqual(signer, authorization.from)) {
      return "FiatTokenV2: invalid signature";
    }
    if (this.balanceOf(authorization.from) < authorization.value) {
      return "ERC20: transfer amount exceeds balance";
    }
    return undefined;
  }

  #transfer(authorization: Authorization, logs: Array<Log>): void {
    const { from, to, value, nonce } = authorization;
    this.#usedAuthorizations.add(authorizationKey(from, nonce));
    this.#balances.set(from.toLowerCase(), this.balanceOf(from) - value);
    this.fund(to, value);
    const token = this.chain.token.address;
    logs.push(
      {
        address: token,
        topics: topics(
          encodeEventTopics({
            abi: tokenAbi,
            eventName: "AuthorizationUsed",
            args: { authorizer: from, nonce },
          }),
        ),
        data: "0x",
      },
      {
        address: token,
        topics: topics(
          encodeEventTopics({ abi: tokenAbi, eventName: "Transfer", args: { from, to } }),
        ),
        data: encodeAbiParameters([{ type: "uint256" }], [value]),
      },
    );
  }

  async #sendRaw(serialized: string): Promise<RpcAnswer> {
    if (!serialized.startsWith("0x02")) {
      return failure(-32_000, "The fake chain only accepts EIP-1559 transactions.");
    }
    const raw: `0x02${string}` = `0x02${serialized.slice(4)}`;
    const transaction = parseTransaction(raw);
    const from = await recoverTransactionAddress({ serializedTransaction: raw });
    const hash = keccak256(raw);
    if (transaction.chainId !== this.chain.chainId) {
      return failure(-32_000, "invalid chain id for signer");
    }
    const expected = this.#nonces.get(from.toLowerCase()) ?? 0;
    const nonce = transaction.nonce ?? 0;
    if (nonce !== expected) {
      const refusal = nonce < expected ? "nonce too low" : "nonce too high";
      this.refusedSends.push(refusal);
      return failure(-32_000, refusal);
    }
    const maxFeePerGas = transaction.maxFeePerGas ?? 0n;
    const to = transaction.to ?? undefined;
    this.sent.push({ hash, from, to, nonce, gas: transaction.gas ?? 0n, maxFeePerGas });
    if (this.droppingSends > 0) {
      this.droppingSends -= 1;
      return ok(hash);
    }
    this.#nonces.set(from.toLowerCase(), nonce + 1);
    if (maxFeePerGas < this.chain.minBaseFeePerGas) {
      return ok(hash);
    }
    this.#blockNumber += 1n;
    const logs: Array<Log> = [];
    let status = true;
    if (to && this.#isToken(to) && transaction.data) {
      const outcome = await this.#token(transaction.data, { logs });
      status = "output" in outcome;
    }
    this.#receipts.set(hash, { from, to, blockNumber: this.#blockNumber, status, logs });
    return ok(hash);
  }

  #receipt(hash: string): Json {
    const key: Hex = `0x${hash.slice(2)}`;
    const receipt = this.#receipts.get(key);
    if (!receipt) {
      this.onReceiptMiss?.();
      return null;
    }
    const blockHash = keccak256(numberToHex(receipt.blockNumber));
    const blockNumber = numberToHex(receipt.blockNumber);
    return {
      transactionHash: key,
      transactionIndex: "0x0",
      blockHash,
      blockNumber,
      from: receipt.from,
      to: receipt.to ?? null,
      cumulativeGasUsed: numberToHex(90_000),
      gasUsed: numberToHex(90_000),
      effectiveGasPrice: numberToHex(this.baseFeePerGas),
      contractAddress: null,
      logsBloom: `0x${"0".repeat(512)}`,
      status: receipt.status ? "0x1" : "0x0",
      type: "0x2",
      logs: receipt.logs.map((log, index) => ({
        ...log,
        blockHash,
        blockNumber,
        transactionHash: key,
        transactionIndex: "0x0",
        logIndex: numberToHex(index),
        removed: false,
      })),
    };
  }
}

function authorizationKey(authorizer: Address, nonce: Hex): string {
  return `${authorizer.toLowerCase()}:${nonce.toLowerCase()}`;
}

function topics(encoded: Array<Hex | Array<Hex> | null>): Array<Hex> {
  return encoded.flatMap((topic) => (typeof topic === "string" ? [topic] : []));
}

function revertData(reason: string): Hex {
  return `0x08c379a0${encodeAbiParameters([{ type: "string" }], [reason]).slice(2)}`;
}

type CallRequest = { to: Address | undefined; data: Hex };

function callRequest(request: unknown): CallRequest {
  if (typeof request !== "object" || request === null) {
    return { to: undefined, data: "0x" };
  }
  const to = "to" in request && typeof request.to === "string" ? getAddress(request.to) : undefined;
  const raw = "data" in request ? request.data : "input" in request ? request.input : undefined;
  const data: Hex = typeof raw === "string" ? `0x${raw.slice(2)}` : "0x";
  return { to, data };
}

type RpcCall = { id: unknown; method: string; params: Array<unknown> };

function rpcCall(call: unknown): RpcCall {
  if (typeof call !== "object" || call === null || !("method" in call)) {
    throw new Error("The fake chain received a request that is not JSON-RPC.");
  }
  const id = "id" in call ? call.id : null;
  const params = "params" in call && Array.isArray(call.params) ? call.params : [];
  return { id, method: String(call.method), params };
}

export function installFakeChains(): Map<number, FakeChain> {
  const fakes = new Map<number, FakeChain>();
  for (const chain of [...chains.mainnet, ...chains.testnet]) {
    fakes.set(chain.chainId, new FakeChain(chain));
  }
  const byUrl = new Map([...fakes.values()].map((fake) => [fake.rpcUrl, fake]));
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const fake = byUrl.get(request.url.replace(/\/$/, ""));
    if (!fake) {
      return realFetch(input, init);
    }
    const body: unknown = await request.json();
    const answers = await Promise.all(
      (Array.isArray(body) ? body : [body]).map(async (raw) => {
        const { id, method, params } = rpcCall(raw);
        return { jsonrpc: "2.0", id, ...(await fake.handle(method, params)) };
      }),
    );
    return Response.json(Array.isArray(body) ? answers : answers[0]);
  });
  return fakes;
}
