import type { Environment } from "@hrld/core/environments";
import { getRequest } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { z } from "zod";
import { fixtureMode } from "@/lib/flags";

export type Deployment = { environment: Environment; mainnetEnabled: boolean };

const health = z.object({ environments: z.array(z.enum(["mainnet", "testnet"])) });

const session = z.object({ provider: z.object({ id: z.string(), signer: z.string() }) });

function environmentOf(value: string | undefined): Environment {
  return value === "mainnet" ? "mainnet" : "testnet";
}

export async function readDeployment(): Promise<Deployment> {
  const environment = environmentOf(env.ENVIRONMENT);
  if (fixtureMode) {
    return { environment, mainnetEnabled: true };
  }
  const reply = await env.RELAYER.fetch("https://relayer/health").catch(() => undefined);
  const parsed = health.safeParse(reply?.ok ? await reply.json() : undefined);
  return {
    environment,
    mainnetEnabled: parsed.success && parsed.data.environments.includes("mainnet"),
  };
}

export async function readSignedIn(): Promise<boolean> {
  if (fixtureMode) {
    return true;
  }
  const cookie = getRequest().headers.get("cookie");
  if (!cookie) {
    return false;
  }
  const reply = await env.RELAYER.fetch("https://relayer/session", { headers: { cookie } }).catch(
    () => undefined,
  );
  if (reply === undefined) {
    return true;
  }
  return reply.ok && session.safeParse(await reply.json()).success;
}
