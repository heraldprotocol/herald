import { env, exports } from "cloudflare:workers";
import {
  decodeAbiParameters,
  encodeFunctionData,
  encodePacked,
  getAddress,
  keccak256,
  parseAbi,
  recoverAddress,
  toHex,
} from "viem";
import type { Address, Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { namehash, packetToBytes } from "viem/ens";
import { beforeAll, describe, expect, test } from "vite-plus/test";
import { newWallet, relayerUrl } from "./fixtures.ts";

const resolverAbi = parseAbi([
  "function resolve(bytes name, bytes data) view returns (bytes)",
  "function addr(bytes32 node, uint256 coinType) view returns (bytes)",
  "function text(bytes32 node, string key) view returns (string)",
]);

const gatewaySigner = privateKeyToAccount(
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
).address;
const resolver: Address = "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD";
const label = `agent-${crypto.randomUUID().slice(0, 8)}`;
const name = `${label}.xhrld.eth`;
const receivingAddress = newWallet().address;

const coinTypes = {
  base: 2_147_492_101n,
  baseSepolia: 2_147_568_180n,
  arbitrumSepolia: 2_147_905_262n,
  arcTestnet: 2_152_525_650n,
};

beforeAll(async () => {
  const providerId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO providers (id, signer, created_at) VALUES (?, ?, ?)").bind(
      providerId,
      newWallet().address,
      Date.now(),
    ),
    env.DB.prepare(
      "INSERT INTO agents (id, provider_id, number, name, receiving_address, created_at) VALUES (?, ?, 0, ?, ?, ?)",
    ).bind(crypto.randomUUID(), providerId, label, receivingAddress, Date.now()),
  ]);
});

function resolveRequest(forName: string, call: Hex): Hex {
  return encodeFunctionData({
    abi: resolverAbi,
    functionName: "resolve",
    args: [toHex(packetToBytes(forName)), call],
  });
}

function addrRequest(forName: string, coinType: bigint): Hex {
  return resolveRequest(
    forName,
    encodeFunctionData({
      abi: resolverAbi,
      functionName: "addr",
      args: [namehash(forName), coinType],
    }),
  );
}

function lookup(environment: string, data: string, sender: string = resolver) {
  return exports.default.fetch(
    `${relayerUrl}/ens/${environment}/${sender.toLowerCase()}/${data}.json`,
    {
      headers: { origin: "https://app.ens.domains" },
    },
  );
}

async function answer(response: Response) {
  const body: { data: Hex } = await response.json();
  const [result, expires, signature] = decodeAbiParameters(
    [{ type: "bytes" }, { type: "uint64" }, { type: "bytes" }],
    body.data,
  );
  const [address] = decodeAbiParameters([{ type: "bytes" }], result);
  return { result, expires, signature, address };
}

async function signerOf(request: Hex, response: Response) {
  const { result, expires, signature } = await answer(response);
  const hash = keccak256(
    encodePacked(
      ["bytes2", "address", "uint64", "bytes32", "bytes32"],
      ["0x1900", resolver, expires, keccak256(request), keccak256(result)],
    ),
  );
  return recoverAddress({ hash, signature });
}

describe("the testnet gateway", () => {
  test.each([coinTypes.baseSepolia, coinTypes.arbitrumSepolia, coinTypes.arcTestnet])(
    "answers coin type %s with the Agent's Receiving Address, signed by the gateway key",
    async (coinType) => {
      const request = addrRequest(name, coinType);

      const response = await lookup("testnet", request);

      expect(response.status).toBe(200);
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
      expect(getAddress((await answer(response.clone())).address)).toBe(receivingAddress);
      expect(await signerOf(request, response)).toBe(gatewaySigner);
    },
  );

  test("answers a mainnet chain with nothing", async () => {
    const response = await lookup("testnet", addrRequest(name, coinTypes.base));

    expect(response.status).toBe(200);
    expect((await answer(response)).address).toBe("0x");
  });

  test("answers an unknown Agent with nothing", async () => {
    const response = await lookup(
      "testnet",
      addrRequest("nobody-here.xhrld.eth", coinTypes.baseSepolia),
    );

    expect(response.status).toBe(200);
    expect((await answer(response)).address).toBe("0x");
  });

  test("expires each answer within five minutes", async () => {
    const before = BigInt(Math.floor(Date.now() / 1000));

    const response = await lookup("testnet", addrRequest(name, coinTypes.baseSepolia));

    const { expires } = await answer(response);
    expect(expires).toBeGreaterThanOrEqual(before + 300n);
    expect(expires).toBeLessThanOrEqual(before + 301n);
  });
});

describe("the mainnet gateway", () => {
  test("answers a mainnet chain with the Receiving Address, even while mainnet is off", async () => {
    const response = await lookup("mainnet", addrRequest(name, coinTypes.base));

    expect(response.status).toBe(200);
    expect(getAddress((await answer(response)).address)).toBe(receivingAddress);
  });

  test("answers a testnet chain with nothing", async () => {
    const response = await lookup("mainnet", addrRequest(name, coinTypes.baseSepolia));

    expect((await answer(response)).address).toBe("0x");
  });
});

describe("refusals", () => {
  test("a record other than an address is not found", async () => {
    const response = await lookup(
      "testnet",
      resolveRequest(
        name,
        encodeFunctionData({
          abi: resolverAbi,
          functionName: "text",
          args: [namehash(name), "url"],
        }),
      ),
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ message: expect.stringContaining("addr") });
  });

  test("a request that isn't a resolve() call is refused", async () => {
    const response = await lookup("testnet", "0x12345678");

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ message: expect.any(String) });
  });

  test("a sender that isn't an address is refused", async () => {
    const response = await lookup("testnet", addrRequest(name, coinTypes.baseSepolia), "0x1234");

    expect(response.status).toBe(400);
  });

  test("an unknown Environment is not found", async () => {
    const response = await lookup("devnet", addrRequest(name, coinTypes.baseSepolia));

    expect(response.status).toBe(404);
  });
});
