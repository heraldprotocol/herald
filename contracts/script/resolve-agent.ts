import { chains } from "@hrld/core/environments";
import {
  createPublicClient,
  decodeAbiParameters,
  encodeFunctionData,
  getAddress,
  http,
  isAddress,
  parseAbi,
  toHex,
  zeroAddress,
} from "viem";
import type { Address } from "viem";
import { getEnsAddress, namehash, packetToBytes } from "viem/ens";
import { mainnet, sepolia } from "viem/chains";

process.loadEnvFile(new URL("../.env", import.meta.url));

const universalResolverAbi = parseAbi([
  "function resolveWithResolver(address resolver, bytes name, bytes data, string[] gateways) view returns (bytes)",
]);
const ethAddrAbi = parseAbi(["function addr(bytes32 node) view returns (address)"]);
const addrAbi = parseAbi(["function addr(bytes32 node, uint256 coinType) view returns (bytes)"]);

function env(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set`);
  }
  return value;
}

function log(line: string): void {
  process.stdout.write(`${line}\n`);
}

const name = env("AGENT_NAME");
const expected = getAddress(env("RECEIVING_ADDRESS"));
const pinnedResolver = process.env.RESOLVER_ADDRESS;
const environment = process.env.ENVIRONMENT ?? "testnet";
if (environment !== "mainnet" && environment !== "testnet") {
  throw new Error("ENVIRONMENT must be mainnet or testnet");
}
const ens =
  environment === "mainnet"
    ? { chain: mainnet, rpcUrl: env("ETHEREUM_RPC_URL") }
    : { chain: sepolia, rpcUrl: env("SEPOLIA_RPC_URL") };
const client = createPublicClient({ chain: ens.chain, transport: http(ens.rpcUrl) });
const universalResolver = ens.chain.contracts.ensUniversalResolver.address;

async function resolve(coinType: bigint | undefined): Promise<string | null> {
  if (pinnedResolver === undefined || !isAddress(pinnedResolver)) {
    const address = await getEnsAddress(client, { name, coinType });
    return address === null ? null : getAddress(address);
  }
  const answer = await client.readContract({
    address: universalResolver,
    abi: universalResolverAbi,
    functionName: "resolveWithResolver",
    args: [
      pinnedResolver,
      toHex(packetToBytes(name)),
      coinType === undefined
        ? encodeFunctionData({ abi: ethAddrAbi, functionName: "addr", args: [namehash(name)] })
        : encodeFunctionData({
            abi: addrAbi,
            functionName: "addr",
            args: [namehash(name), coinType],
          }),
      ["x-batch-gateway:true"],
    ],
  });
  const [address] = decodeAbiParameters(
    [{ type: coinType === undefined ? "address" : "bytes" }],
    answer,
  );
  return address === "0x" || address === zeroAddress ? null : getAddress(address);
}

let failed = false;
function check(label: string, actual: string | null, want: Address | null): void {
  const ok = actual === want;
  failed ||= !ok;
  log(
    `${ok ? "ok  " : "FAIL"} ${label}: ${actual ?? "nothing"}${ok ? "" : `, expected ${want ?? "nothing"}`}`,
  );
}

log(
  `Resolving ${name} on ${ens.chain.name} through the Universal Resolver${pinnedResolver ? ` with resolver ${pinnedResolver}` : ""}`,
);
for (const chain of chains[environment]) {
  check(`${chain.name} (coinType ${chain.coinType})`, await resolve(chain.coinType), expected);
}
check("no coinType", await resolve(undefined), null);
check("default EVM coinType", await resolve(0x80_00_00_00n), null);
process.exitCode = failed ? 1 : 0;
