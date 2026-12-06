import { setupMessages } from "@hrld/core/account-setup";
import { withdrawalJson, withdrawalTypedData } from "@hrld/core/withdrawals";
import { getAddress, isAddress, isHex } from "viem";
import type { Address, Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";
import { z } from "zod";

const relayerUrl = process.env.RELAYER_URL ?? "http://localhost:5173";
const signerKey = process.env.SIGNER_PRIVATE_KEY;
const expectedAddress = process.env.RECEIVING_ADDRESS;
const phase = process.argv[2];

if (!signerKey || !isHex(signerKey) || !expectedAddress || !isAddress(expectedAddress)) {
  console.error("Set SIGNER_PRIVATE_KEY and RECEIVING_ADDRESS.");
  process.exit(1);
}

const signer = privateKeyToAccount(signerKey);

const address = z
  .string()
  .refine((value) => isAddress(value, { strict: false }))
  .transform((value): Address => getAddress(value));

const nonceBody = z.object({ nonce: z.string() });

const agentBody = z.object({ id: z.string(), receivingAddress: address });

const agentsBody = z.object({ agents: z.array(agentBody) });

const createdBody = z.object({ agent: agentBody });

const chainBody = z.object({
  chainId: z.number(),
  status: z.string(),
  inFlight: z.string().nullable(),
  error: z.string().nullable(),
});

const chainsBody = z.object({ chains: z.array(chainBody) });

const setupBody = z.object({
  setup: z.object({
    chainId: z.number(),
    account: address,
    signer: address,
    stablecoin: address,
    operator: address,
    nonce: z.string(),
    deadline: z.string(),
    steps: z.array(z.union([z.literal(1), z.literal(2), z.literal(3)])),
  }),
});

const withdrawalBody = z.object({
  withdrawal: z.object({
    id: z.string(),
    status: z.string(),
    transfersDelivered: z.number(),
    operator: address,
    message: z.unknown(),
    transfers: z.array(
      z.object({
        kind: z.string(),
        chainId: z.number(),
        status: z.string(),
      }),
    ),
  }),
});

let cookie = "";

async function call(
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${relayerUrl}${path}`, {
    ...init,
    headers: { "content-type": "application/json", cookie },
  });
  const setCookie = response.headers.get("set-cookie");
  if (setCookie) {
    cookie = setCookie.split(";")[0] ?? "";
  }
  const text = await response.text();
  const body: unknown = text === "" ? {} : JSON.parse(text);
  return { status: response.status, body };
}

function log(label: string, value: unknown): void {
  process.stdout.write(`${label} ${JSON.stringify(value, undefined, 2)}\n`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function signIn(): Promise<void> {
  const { nonce } = nonceBody.parse((await call("/session/nonce", { method: "POST" })).body);
  const now = Date.now();
  const message = createSiweMessage({
    domain: new URL(relayerUrl).host,
    address: signer.address,
    statement: "Sign in to Herald with this wallet as your Signer.",
    uri: relayerUrl,
    version: "1",
    chainId: 1,
    nonce,
    issuedAt: new Date(now),
    expirationTime: new Date(now + 5 * 60_000),
  });
  const signature = await signer.signMessage({ message });
  const signedIn = await call("/session", {
    method: "POST",
    body: JSON.stringify({ message, signature }),
  });
  if (signedIn.status >= 300) {
    throw new Error(`Sign-in failed: ${JSON.stringify(signedIn.body)}`);
  }
}

async function agent(): Promise<z.infer<typeof agentBody>> {
  const [listed] = agentsBody.parse((await call("/agents")).body).agents;
  const found =
    listed ??
    createdBody.parse(
      (
        await call("/agents", {
          method: "POST",
          body: JSON.stringify({ label: `xchain-${Date.now().toString(36)}` }),
        })
      ).body,
    ).agent;
  if (found.receivingAddress !== getAddress(expectedAddress ?? "")) {
    throw new Error(
      `The Agent's Receiving Address is ${found.receivingAddress}, not the funded one.`,
    );
  }
  return found;
}

async function chainStatus(agentId: string, chainId: number) {
  const { chains } = chainsBody.parse((await call(`/agents/${agentId}/chains`)).body);
  const found = chains.find((chain) => chain.chainId === chainId);
  if (!found) {
    throw new Error(`The Relayer lists no chain ${chainId}.`);
  }
  return found;
}

async function waitFor(
  description: string,
  check: () => Promise<boolean>,
  timeoutMs = 10 * 60_000,
): Promise<void> {
  const start = Date.now();
  while (!(await check())) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out waiting for ${description}.`);
    }
    await sleep(3000);
  }
}

async function setUp(agentId: string, chainId: number): Promise<void> {
  let state = await chainStatus(agentId, chainId);
  log(`chain ${chainId}`, state);
  if (state.status === "set_up") {
    return;
  }
  if (state.status === "not_deployed" && state.inFlight === null) {
    const deployed = await call(`/agents/${agentId}/chains/${chainId}/deploy`, { method: "POST" });
    log("deploy", deployed.body);
    if (deployed.status >= 300) {
      throw new Error(`The deploy on ${chainId} was refused.`);
    }
  }
  await waitFor(`the deploy on ${chainId}`, async () => {
    state = await chainStatus(agentId, chainId);
    return state.status !== "not_deployed" && state.inFlight === null;
  });
  if (state.status === "set_up") {
    return;
  }
  const requested = await call(`/agents/${agentId}/chains/${chainId}/setup`);
  const parsed = setupBody.safeParse(requested.body);
  if (!parsed.success) {
    throw new Error(`The setup on ${chainId} was refused: ${JSON.stringify(requested.body)}`);
  }
  const { setup } = parsed.data;
  const messages = setupMessages({
    ...setup,
    nonce: BigInt(setup.nonce),
    deadline: BigInt(setup.deadline),
  });
  const signatures: Array<Hex> = [];
  for (const { typedData } of messages) {
    signatures.push(await signer.signTypedData(typedData));
  }
  const submitted = await call(`/agents/${agentId}/chains/${chainId}/setup`, {
    method: "POST",
    body: JSON.stringify({ nonce: setup.nonce, deadline: setup.deadline, signatures }),
  });
  log("setup", submitted.body);
  await waitFor(`the setup on ${chainId}`, async () => {
    state = await chainStatus(agentId, chainId);
    return state.status === "set_up" || state.error !== null;
  });
  log(`chain ${chainId}`, state);
}

function inAnyBridgeOrder(kinds: Array<string>): string {
  return JSON.stringify([...kinds.slice(0, -1).toSorted(), kinds.at(-1)]);
}

async function withdraw(
  agentId: string,
  request: { chainId: number; token: Address; recipient: Address; amount?: string },
  expectedKinds: Array<string>,
): Promise<void> {
  const built = await call(`/agents/${agentId}/withdrawals`, {
    method: "POST",
    body: JSON.stringify(request),
  });
  log("built", built.body);
  const { withdrawal } = withdrawalBody.parse(built.body);
  const kinds = withdrawal.transfers.map((transfer) => `${transfer.kind}@${transfer.chainId}`);
  if (inAnyBridgeOrder(kinds) !== inAnyBridgeOrder(expectedKinds)) {
    throw new Error(`Unexpected Transfers ${kinds.join(", ")}. Not approving.`);
  }
  const signature = await signer.signTypedData(
    withdrawalTypedData(withdrawalJson.parse(withdrawal.message), withdrawal.operator),
  );
  const approved = await call(`/agents/${agentId}/withdrawals/${withdrawal.id}/approval`, {
    method: "POST",
    body: JSON.stringify({ signature }),
  });
  if (approved.status >= 300) {
    throw new Error(`The Approval was refused: ${JSON.stringify(approved.body)}`);
  }
  let last = "";
  await waitFor(
    "the Withdrawal to end",
    async () => {
      const { body } = await call(`/agents/${agentId}/withdrawals/${withdrawal.id}`);
      const current = withdrawalBody.parse(body).withdrawal;
      const summary = `${current.status} ${current.transfers.map((transfer) => `${transfer.kind}:${transfer.status}`).join(" ")}`;
      if (summary !== last) {
        last = summary;
        process.stdout.write(`${new Date().toISOString()} ${summary}\n`);
      }
      if (current.status === "completed" || current.status === "failed") {
        log("ended", body);
        return true;
      }
      return false;
    },
    40 * 60_000,
  );
}

const usdcArbitrum: Address = "0xaf88d065e77c8cC2239327C5EDb3A432268e5831";
const usdcArc: Address = "0x3600000000000000000000000000000000000000";
const eth: Address = "0x0000000000000000000000000000000000000000";

await signIn();
const { id, receivingAddress } = await agent();
log("agent", { id, receivingAddress });

if (phase === "setup") {
  await setUp(id, 8453);
  await setUp(id, 42_161);
} else if (phase === "setup-arc") {
  await setUp(id, 5042);
} else if (phase === "setup-robinhood") {
  await setUp(id, 4663);
} else if (phase === "base-to-arbitrum") {
  await withdraw(
    id,
    { chainId: 42_161, token: usdcArbitrum, recipient: receivingAddress, amount: "2" },
    ["BRIDGE@8453", "TRANSFER@42161"],
  );
} else if (phase === "scenario-3") {
  const recipient = process.env.RECIPIENT;
  if (!recipient || !isAddress(recipient)) {
    throw new Error("Set RECIPIENT.");
  }
  await withdraw(id, { chainId: 8453, token: eth, recipient: getAddress(recipient) }, [
    "BRIDGE@42161",
    "SWAP@8453",
  ]);
} else if (phase === "scenario-5") {
  const recipient = process.env.RECIPIENT;
  if (!recipient || !isAddress(recipient)) {
    throw new Error("Set RECIPIENT.");
  }
  await withdraw(id, { chainId: 5042, token: usdcArc, recipient: getAddress(recipient) }, [
    "BRIDGE@8453",
    "TRANSFER@5042",
  ]);
} else if (phase === "scenario-4") {
  const recipient = process.env.RECIPIENT;
  if (!recipient || !isAddress(recipient)) {
    throw new Error("Set RECIPIENT.");
  }
  await withdraw(id, { chainId: 8453, token: eth, recipient: getAddress(recipient) }, [
    "BRIDGE@42161",
    "BRIDGE@4663",
    "SWAP@8453",
  ]);
} else {
  log("balances", (await call(`/agents/${id}/balances`)).body);
}
