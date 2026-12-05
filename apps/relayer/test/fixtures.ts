import { exports } from "cloudflare:workers";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { PrivateKeyAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";

export const relayerUrl = "https://relayer.test";

export function newWallet(): PrivateKeyAccount {
  return privateKeyToAccount(generatePrivateKey());
}

export async function requestNonce(): Promise<string> {
  const response = await exports.default.fetch(`${relayerUrl}/session/nonce`, { method: "POST" });
  const body: { nonce: string } = await response.json();
  return body.nonce;
}

export function signInMessage(
  wallet: PrivateKeyAccount,
  nonce: string,
  overrides: { domain?: string; issuedAt?: Date; expirationTime?: Date } = {},
): string {
  const now = Date.now();
  return createSiweMessage({
    domain: overrides.domain ?? "relayer.test",
    address: wallet.address,
    statement: "Sign in to Herald with this wallet as your Signer.",
    uri: relayerUrl,
    version: "1",
    chainId: 84_532,
    nonce,
    issuedAt: overrides.issuedAt ?? new Date(now),
    expirationTime: overrides.expirationTime ?? new Date(now + 5 * 60_000),
  });
}

export async function postSignIn(
  body: { message: string; signature: string },
  ip: string = newIp(),
): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/session`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": ip },
    body: JSON.stringify(body),
  });
}

export async function signIn(wallet: PrivateKeyAccount, ip: string = newIp()): Promise<Response> {
  const message = signInMessage(wallet, await requestNonce());
  const signature = await wallet.signMessage({ message });
  return postSignIn({ message, signature }, ip);
}

export function sessionCookie(response: Response): string {
  const header = response.headers.get("set-cookie") ?? "";
  return header.split(";")[0] ?? "";
}

export async function getSession(cookie: string): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/session`, { headers: { cookie } });
}

export function newIp(): string {
  const [a, b, c] = crypto.getRandomValues(new Uint8Array(3));
  return `10.${a}.${b}.${c}`;
}

export async function signedInCookie(wallet: PrivateKeyAccount = newWallet()): Promise<string> {
  return sessionCookie(await signIn(wallet));
}

export async function createAgent(
  cookie: string,
  body: { label: string },
  ip: string = newIp(),
): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/agents`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie, "cf-connecting-ip": ip },
    body: JSON.stringify(body),
  });
}

export async function listAgents(cookie: string): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/agents`, { headers: { cookie } });
}

export async function checkName(cookie: string, label: string): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/agents/names/${encodeURIComponent(label)}`, {
    headers: { cookie },
  });
}

export function newLabel(): string {
  return `agent-${crypto.randomUUID().slice(0, 8)}`;
}

export async function chainSetups(cookie: string, agentId: string): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/agents/${agentId}/chains`, { headers: { cookie } });
}

export async function deployOn(
  cookie: string,
  agentId: string,
  chainId: number,
): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/agents/${agentId}/chains/${chainId}/deploy`, {
    method: "POST",
    headers: { cookie },
  });
}

export async function requestSetup(
  cookie: string,
  agentId: string,
  chainId: number,
): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/agents/${agentId}/chains/${chainId}/setup`, {
    headers: { cookie },
  });
}

export async function submitSetup(
  cookie: string,
  agentId: string,
  chainId: number,
  body: { nonce: string; deadline: string; signatures: Array<string> },
): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/agents/${agentId}/chains/${chainId}/setup`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

export async function balances(cookie: string, agentId: string): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/agents/${agentId}/balances`, {
    headers: { cookie },
  });
}

export async function buildWithdrawal(
  cookie: string,
  agentId: string,
  body: { chainId: number; token: string; recipient: string; amount?: unknown },
): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/agents/${agentId}/withdrawals`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

export async function approveWithdrawal(
  cookie: string,
  agentId: string,
  withdrawalId: string,
  signature: string,
): Promise<Response> {
  return exports.default.fetch(
    `${relayerUrl}/agents/${agentId}/withdrawals/${withdrawalId}/approval`,
    {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ signature }),
    },
  );
}

export async function getWithdrawal(
  cookie: string,
  agentId: string,
  withdrawalId: string,
): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/agents/${agentId}/withdrawals/${withdrawalId}`, {
    headers: { cookie },
  });
}

export async function listWithdrawals(cookie: string, agentId: string): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/agents/${agentId}/withdrawals`, {
    headers: { cookie },
  });
}

export async function listApiKeys(cookie: string): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/api-keys`, { headers: { cookie } });
}

export async function createApiKey(cookie: string, body: { name: unknown }): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/api-keys`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

export async function revokeApiKey(cookie: string, id: string): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/api-keys/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { cookie },
  });
}

export async function quoteWithdrawal(
  cookie: string,
  agentId: string,
  body: { chainId: number; token: string; recipient: string; amount?: unknown },
): Promise<Response> {
  return exports.default.fetch(`${relayerUrl}/agents/${agentId}/withdrawals/quote`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}
