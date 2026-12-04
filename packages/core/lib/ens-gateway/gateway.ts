import { Result, TaggedError } from "better-result";
import {
  decodeFunctionData,
  encodeAbiParameters,
  encodePacked,
  hexToBytes,
  keccak256,
  parseAbi,
  size,
  slice,
  toFunctionSelector,
  zeroAddress,
} from "viem";
import type { Address, Hex } from "viem";
import { chains } from "../environments.ts";
import type { Environment } from "../environments.ts";
import { decodeDnsName } from "./dns-name.ts";

export const answerLifetimeSeconds = 300;

export type AgentRecords<E> = {
  receivingAddress(label: string): Promise<Result<Address | undefined, E>>;
};

export type EnsSigner = { sign(args: { hash: Hex }): Promise<Hex> };

export type EnsGatewayConfig<E> = {
  parent: string;
  records: AgentRecords<E>;
  signer: EnsSigner;
  now: () => Date;
};

export type EnsGatewayRequest = { environment: Environment; sender: Address; data: Hex };

export type EnsGateway<E> = {
  answer(request: EnsGatewayRequest): Promise<Result<Hex, EnsGatewayError | E>>;
};

export class EnsRequestMalformedError extends TaggedError("EnsRequestMalformedError")<{
  reason: string;
  message: string;
}> {
  constructor(args: { reason: string }) {
    super({
      ...args,
      message: `The CCIP-Read request is not a resolve(name, data) call the gateway can read: ${args.reason}. Nothing was signed. Send the callData from the resolver's OffchainLookup unchanged.`,
    });
  }
}

export class EnsUnsupportedRecordError extends TaggedError("EnsUnsupportedRecordError")<{
  selector: Hex;
  message: string;
}> {
  constructor(args: { selector: Hex }) {
    super({
      ...args,
      message: `The gateway answers only addr(node) and addr(node, coinType), not the record with selector ${args.selector}. Nothing was signed. Agent names hold address records only.`,
    });
  }
}

export type EnsGatewayError = EnsRequestMalformedError | EnsUnsupportedRecordError;

const resolveAbi = parseAbi(["function resolve(bytes name, bytes data) view returns (bytes)"]);

const addrAbi = parseAbi([
  "function addr(bytes32 node) view returns (address)",
  "function addr(bytes32 node, uint256 coinType) view returns (bytes)",
]);

const addrSelectors = new Set(addrAbi.map((item) => toFunctionSelector(item)));

type AddrQuery = { label: string | undefined; coinType: bigint | undefined };

export function createEnsGateway<E>(config: EnsGatewayConfig<E>): EnsGateway<E> {
  const parentLabels = config.parent.split(".");

  function agentLabel(labels: Array<string>): string | undefined {
    if (labels.length !== parentLabels.length + 1) {
      return undefined;
    }
    const [label, ...rest] = labels;
    return rest.every((part, index) => part === parentLabels[index]) ? label : undefined;
  }

  function parse(data: Hex): Result<AddrQuery, EnsGatewayError> {
    const resolve = Result.try(() => decodeFunctionData({ abi: resolveAbi, data }));
    if (resolve.isErr()) {
      return Result.err(new EnsRequestMalformedError({ reason: "it isn't a resolve() call" }));
    }
    const [name, call] = resolve.value.args;
    const labels = decodeDnsName(hexToBytes(name));
    if (labels === undefined) {
      return Result.err(
        new EnsRequestMalformedError({ reason: "its name isn't a DNS-encoded name" }),
      );
    }
    if (size(call) < 4) {
      return Result.err(new EnsRequestMalformedError({ reason: "its record call is empty" }));
    }
    const selector = slice(call, 0, 4);
    if (!addrSelectors.has(selector)) {
      return Result.err(new EnsUnsupportedRecordError({ selector }));
    }
    const addr = Result.try(() => decodeFunctionData({ abi: addrAbi, data: call }));
    if (addr.isErr()) {
      return Result.err(new EnsRequestMalformedError({ reason: "its addr() call is truncated" }));
    }
    const [, coinType] = addr.value.args;
    return Result.ok({ label: agentLabel(labels), coinType });
  }

  async function result(
    environment: Environment,
    { label, coinType }: AddrQuery,
  ): Promise<Result<Hex, E>> {
    if (coinType === undefined) {
      return Result.ok(encodeAbiParameters([{ type: "address" }], [zeroAddress]));
    }
    const empty = encodeAbiParameters([{ type: "bytes" }], ["0x"]);
    const served = chains[environment].some((chain) => chain.coinType === coinType);
    if (label === undefined || !served) {
      return Result.ok(empty);
    }
    const address = await config.records.receivingAddress(label);
    return address.map((found) =>
      found === undefined ? empty : encodeAbiParameters([{ type: "bytes" }], [found]),
    );
  }

  async function sign(request: EnsGatewayRequest, answer: Hex): Promise<Hex> {
    const expires = BigInt(Math.floor(config.now().getTime() / 1000) + answerLifetimeSeconds);
    const hash = keccak256(
      encodePacked(
        ["bytes2", "address", "uint64", "bytes32", "bytes32"],
        ["0x1900", request.sender, expires, keccak256(request.data), keccak256(answer)],
      ),
    );
    const signature = await config.signer.sign({ hash });
    return encodeAbiParameters(
      [{ type: "bytes" }, { type: "uint64" }, { type: "bytes" }],
      [answer, expires, signature],
    );
  }

  return {
    async answer(request) {
      const query = parse(request.data);
      if (query.isErr()) {
        return Result.err(query.error);
      }
      const answer = await result(request.environment, query.value);
      if (answer.isErr()) {
        return Result.err(answer.error);
      }
      return Result.ok(await sign(request, answer.value));
    },
  };
}
