import { Result, TaggedError } from "better-result";
import {
  decodeAbiParameters,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  isHex,
  parseAbi,
  toHex,
} from "viem";
import type { Address, Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { namehash, packetToBytes } from "viem/ens";
import { describe, expect, it } from "vite-plus/test";
import { createEnsGateway } from "../ens-gateway.ts";
import type { AgentRecords } from "../ens-gateway.ts";
import fixtures from "./fixtures/ens-gateway/answers.json" with { type: "json" };

const resolverAbi = parseAbi([
  "function resolve(bytes name, bytes data) view returns (bytes)",
  "function addr(bytes32 node) view returns (address)",
  "function addr(bytes32 node, uint256 coinType) view returns (bytes)",
  "function text(bytes32 node, string key) view returns (string)",
]);

const gatewayKey = "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318";
const resolver: Address = "0x7a1b0c55d1fa6e0b6a41d4f7ea4d2cde34f1b0a7";
const receivingAddress: Address = "0x5B38Da6a701c568545dCfcB03FcB875f56beddC4";
const now = new Date("2026-12-05T12:00:00Z");
const nowSeconds = BigInt(now.getTime() / 1000);

const coinTypes = {
  ethereum: 60n,
  defaultEvm: 0x80_00_00_00n,
  base: 2_147_492_101n,
  arbitrum: 2_147_525_809n,
  arc: 2_147_488_690n,
  robinhood: 2_147_488_311n,
  monad: 2_147_483_791n,
  baseSepolia: 2_147_568_180n,
  arbitrumSepolia: 2_147_905_262n,
  arcTestnet: 2_152_525_650n,
};

function hex(value: string): Hex {
  if (!isHex(value)) {
    throw new Error(`Expected hex, got ${value}`);
  }
  return value;
}

class RecordsDownError extends TaggedError("RecordsDownError")<{ message: string }> {}

function records(agents: Record<string, Address>): AgentRecords<RecordsDownError> {
  return { receivingAddress: async (label) => Result.ok(agents[label]) };
}

function gateway(agentRecords = records({ weather: receivingAddress })) {
  return createEnsGateway({
    parent: "xhrld.eth",
    records: agentRecords,
    signer: privateKeyToAccount(gatewayKey),
    now: () => now,
  });
}

function addrRequest(name: string, coinType?: bigint): Hex {
  const call =
    coinType === undefined
      ? encodeFunctionData({ abi: resolverAbi, functionName: "addr", args: [namehash(name)] })
      : encodeFunctionData({
          abi: resolverAbi,
          functionName: "addr",
          args: [namehash(name), coinType],
        });
  return resolveRequest(name, call);
}

function resolveRequest(name: string, call: Hex): Hex {
  return encodeFunctionData({
    abi: resolverAbi,
    functionName: "resolve",
    args: [toHex(packetToBytes(name)), call],
  });
}

function decodeAnswer(answer: Hex) {
  const [result, expires, signature] = decodeAbiParameters(
    [{ type: "bytes" }, { type: "uint64" }, { type: "bytes" }],
    answer,
  );
  return { result, expires, signature };
}

async function addressFor(environment: "mainnet" | "testnet", name: string, coinType: bigint) {
  const answer = await gateway().answer({
    environment,
    sender: resolver,
    data: addrRequest(name, coinType),
  });
  if (answer.isErr()) {
    throw answer.error;
  }
  return decodeFunctionResult({
    abi: resolverAbi,
    functionName: "addr",
    args: [namehash(name), coinType],
    data: decodeAnswer(answer.value).result,
  });
}

describe("answering addr(node, coinType)", () => {
  it.each([coinTypes.baseSepolia, coinTypes.arbitrumSepolia, coinTypes.arcTestnet])(
    "gives the Receiving Address for testnet coin type %s",
    async (coinType) => {
      expect(await addressFor("testnet", "weather.xhrld.eth", coinType)).toBe(
        receivingAddress.toLowerCase(),
      );
    },
  );

  it.each([
    coinTypes.base,
    coinTypes.arbitrum,
    coinTypes.arc,
    coinTypes.robinhood,
    coinTypes.monad,
  ])("gives the Receiving Address for mainnet coin type %s", async (coinType) => {
    expect(await addressFor("mainnet", "weather.xhrld.eth", coinType)).toBe(
      receivingAddress.toLowerCase(),
    );
  });

  it("gives nothing on testnet for a mainnet chain", async () => {
    expect(await addressFor("testnet", "weather.xhrld.eth", coinTypes.base)).toBe("0x");
  });

  it("gives nothing on mainnet for a testnet chain", async () => {
    expect(await addressFor("mainnet", "weather.xhrld.eth", coinTypes.baseSepolia)).toBe("0x");
  });

  it.each([
    ["Ethereum (coin type 60)", coinTypes.ethereum],
    ["the default EVM record", coinTypes.defaultEvm],
  ])("gives nothing for %s", async (_, coinType) => {
    expect(await addressFor("testnet", "weather.xhrld.eth", coinType)).toBe("0x");
  });

  it.each(["nobody.xhrld.eth", "xhrld.eth", "sub.weather.xhrld.eth", "weather.other.eth"])(
    "gives nothing for %s",
    async (name) => {
      expect(await addressFor("testnet", name, coinTypes.baseSepolia)).toBe("0x");
    },
  );
});

describe("answering addr(node)", () => {
  it("gives the zero address, because coin type 60 has no Receiving Address", async () => {
    const name = "weather.xhrld.eth";
    const answer = await gateway().answer({
      environment: "testnet",
      sender: resolver,
      data: addrRequest(name),
    });

    expect(answer.isOk()).toBe(true);
    const address = decodeFunctionResult({
      abi: resolverAbi,
      functionName: "addr",
      args: [namehash(name)],
      data: decodeAnswer(answer.unwrap()).result,
    });
    expect(address).toBe("0x0000000000000000000000000000000000000000");
  });
});

describe("signing", () => {
  it("expires each answer five minutes after it is made", async () => {
    const answer = await gateway().answer({
      environment: "testnet",
      sender: resolver,
      data: addrRequest("weather.xhrld.eth", coinTypes.baseSepolia),
    });

    expect(decodeAnswer(answer.unwrap()).expires).toBe(nowSeconds + 300n);
  });

  it.each(fixtures.cases)("signs $name exactly as the shared fixture", async (fixture) => {
    const fixtureGateway = createEnsGateway({
      parent: fixtures.parent,
      records: records({ weather: getAddress(fixtures.agents.weather) }),
      signer: privateKeyToAccount(hex(fixtures.signerKey)),
      now: () => new Date(fixtures.now * 1000),
    });

    const answer = await fixtureGateway.answer({
      environment: "testnet",
      sender: getAddress(fixtures.resolver),
      data: hex(fixture.request),
    });

    expect(answer.unwrap()).toBe(fixture.response);
  });
});

describe("refusing", () => {
  it("refuses a record other than an address", async () => {
    const name = "weather.xhrld.eth";
    const answer = await gateway().answer({
      environment: "testnet",
      sender: resolver,
      data: resolveRequest(
        name,
        encodeFunctionData({
          abi: resolverAbi,
          functionName: "text",
          args: [namehash(name), "avatar"],
        }),
      ),
    });

    expect(answer.isErr() && answer.error).toMatchObject({
      _tag: "EnsUnsupportedRecordError",
      selector: "0x59d1d43c",
    });
  });

  it.each([
    ["not a resolve() call", "0x12345678"],
    [
      "a resolve() call with a truncated name",
      resolveRequest("weather.xhrld.eth", "0x").slice(0, 80),
    ],
    [
      "a resolve() call whose name runs past its end",
      encodeFunctionData({
        abi: resolverAbi,
        functionName: "resolve",
        args: ["0x0a77656174686572", "0x"],
      }),
    ],
  ])("refuses %s as malformed", async (_, data) => {
    const answer = await gateway().answer({
      environment: "testnet",
      sender: resolver,
      data: hex(data),
    });

    expect(answer.isErr() && answer.error).toMatchObject({ _tag: "EnsRequestMalformedError" });
  });

  it("passes on a failure to read the Agent's records", async () => {
    const failing: AgentRecords<RecordsDownError> = {
      receivingAddress: async () => Result.err(new RecordsDownError({ message: "down" })),
    };

    const answer = await gateway(failing).answer({
      environment: "testnet",
      sender: resolver,
      data: addrRequest("weather.xhrld.eth", coinTypes.baseSepolia),
    });

    expect(answer.isErr() && answer.error).toMatchObject({ _tag: "RecordsDownError" });
  });
});
