import { enabledChains } from "@hrld/core/environments";
import type { Token } from "@hrld/core/environments";
import { Result } from "better-result";
import { erc20Abi } from "viem";
import type { Address, PublicClient } from "viem";
import { chainClient } from "../chains/clients.ts";
import type { EnabledChain } from "../chains/clients.ts";
import type { DatabaseError } from "../database.ts";
import { ChainUnavailableError } from "../receiving-addresses/errors.ts";
import type { AgentNotFoundError } from "../receiving-addresses/errors.ts";
import { ownedAgent } from "../receiving-addresses/setup.ts";
import type { SetupDeps } from "../receiving-addresses/setup.ts";
import type { Provider } from "../session/sessions.ts";

export type Balance = {
  chainId: number;
  name: string;
  environment: string;
  token: Token;
  amount: string | null;
};

export async function readBalance(
  client: PublicClient,
  chain: EnabledChain,
  account: Address,
): Promise<Result<bigint, ChainUnavailableError>> {
  return Result.tryPromise({
    try: () =>
      client.readContract({
        address: chain.token.address,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [account],
      }),
    catch: (cause) => new ChainUnavailableError({ chainName: chain.name, cause }),
  });
}

export async function listBalances(
  deps: SetupDeps,
  provider: Provider,
  agentId: string,
): Promise<Result<Array<Balance>, AgentNotFoundError | DatabaseError>> {
  return Result.gen(async function* () {
    const agent = yield* Result.await(ownedAgent(deps.db, provider, agentId));
    const list = await Promise.all(
      enabledChains(deps.env.MAINNET_ENABLED).map(async (chain): Promise<Balance> => {
        const client = chainClient(deps.env, chain);
        const amount = client ? await readBalance(client, chain, agent.account) : undefined;
        return {
          chainId: chain.chainId,
          name: chain.name,
          environment: chain.environment,
          token: chain.token,
          amount: amount?.isOk() ? amount.value.toString() : null,
        };
      }),
    );
    return Result.ok(list);
  });
}
