import { exports } from "cloudflare:workers";
import { decodeAbiParameters, encodeFunctionData, parseAbi, toHex } from "viem";
import type { Address, Hex } from "viem";
import { namehash, packetToBytes } from "viem/ens";
import { relayerUrl } from "./fixtures.ts";

export const resolverAbi = parseAbi([
  "function resolve(bytes name, bytes data) view returns (bytes)",
  "function addr(bytes32 node, uint256 coinType) view returns (bytes)",
  "function text(bytes32 node, string key) view returns (string)",
]);

export const resolver: Address = "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD";

export const coinTypes = {
  base: 2_147_492_101n,
  arbitrum: 2_147_525_809n,
  arc: 2_147_488_690n,
  robinhood: 2_147_488_311n,
  monad: 2_147_483_791n,
  baseSepolia: 2_147_568_180n,
  arbitrumSepolia: 2_147_905_262n,
  arcTestnet: 2_152_525_650n,
};

export function resolveRequest(forName: string, call: Hex): Hex {
  return encodeFunctionData({
    abi: resolverAbi,
    functionName: "resolve",
    args: [toHex(packetToBytes(forName)), call],
  });
}

export function addrRequest(forName: string, coinType: bigint): Hex {
  return resolveRequest(
    forName,
    encodeFunctionData({
      abi: resolverAbi,
      functionName: "addr",
      args: [namehash(forName), coinType],
    }),
  );
}

export function lookup(environment: string, data: string, sender: string = resolver) {
  return exports.default.fetch(
    `${relayerUrl}/ens/${environment}/${sender.toLowerCase()}/${data}.json`,
    {
      headers: { origin: "https://app.ens.domains" },
    },
  );
}

export async function answer(response: Response) {
  const body: { data: Hex } = await response.json();
  const [result, expires, signature] = decodeAbiParameters(
    [{ type: "bytes" }, { type: "uint64" }, { type: "bytes" }],
    body.data,
  );
  const [address] = decodeAbiParameters([{ type: "bytes" }], result);
  return { result, expires, signature, address };
}
