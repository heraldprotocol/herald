import { setupMessages } from "@hrld/core/account-setup";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Result, TaggedError } from "better-result";
import { useState } from "react";
import { isAddressEqual } from "viem";
import type { Hex } from "viem";
import { useAccount, useSignTypedData, useSwitchChain } from "wagmi";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { Spinner } from "@/components/ui/spinner";
import { deployReceivingAddress, fetchChainSetups, requestSetup, submitSetup } from "@/lib/relayer";
import type { ChainSetup, ChainStatus } from "@/lib/relayer";
import { wagmiConfig } from "@/lib/wallet";

const statusLabels: Record<ChainStatus, string> = {
  not_deployed: "Not deployed",
  deployed: "Not set up",
  set_up: "Set up",
  unavailable: "Unavailable",
};

class NotTheSignerError extends TaggedError("NotTheSignerError")<{
  signer: string;
  message: string;
}> {
  constructor(args: { signer: string }) {
    super({ ...args, message: `Connect your Signer, ${args.signer}, to sign the setup.` });
  }
}

class NetworkSwitchDeclinedError extends TaggedError("NetworkSwitchDeclinedError")<{
  chainName: string;
  cause: unknown;
  message: string;
}> {
  constructor(args: { chainName: string; cause: unknown }) {
    super({
      ...args,
      message: `The wallet didn’t switch to ${args.chainName}. Switch it and try again.`,
    });
  }
}

class SetupSignatureDeclinedError extends TaggedError("SetupSignatureDeclinedError")<{
  step: number;
  cause: unknown;
  message: string;
}> {
  constructor(args: { step: number; cause: unknown }) {
    super({
      ...args,
      message: `The wallet didn’t sign setup message ${args.step} of 3. Try again.`,
    });
  }
}

export function ReceivingAddressSetup({ agentId }: { agentId: string }) {
  const queryClient = useQueryClient();
  const setupsKey = ["chain-setups", agentId];
  const setups = useQuery({ queryKey: setupsKey, queryFn: () => fetchChainSetups(agentId) });

  if (setups.data === undefined) {
    return <Spinner />;
  }
  return setups.data.match({
    ok: (chains) => (
      <ItemGroup className="gap-2">
        {chains.map((chain) => (
          <ChainRow
            key={chain.chainId}
            agentId={agentId}
            chain={chain}
            onChanged={() => void queryClient.invalidateQueries({ queryKey: setupsKey })}
          />
        ))}
      </ItemGroup>
    ),
    err: (error) => (
      <Alert variant="destructive">
        <AlertTitle>Couldn’t check the chains</AlertTitle>
        <AlertDescription>{error.message}</AlertDescription>
      </Alert>
    ),
  });
}

function ChainRow({
  agentId,
  chain,
  onChanged,
}: {
  agentId: string;
  chain: ChainSetup;
  onChanged: () => void;
}) {
  const { address } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { signTypedDataAsync } = useSignTypedData();
  const [progress, setProgress] = useState<string>();
  const [error, setError] = useState<string>();
  const walletChain = wagmiConfig.chains.find((known) => known.id === chain.chainId);

  async function handleSetUp() {
    if (!walletChain) {
      return;
    }
    setError(undefined);
    const outcome = await Result.gen(async function* () {
      if (chain.status === "not_deployed") {
        setProgress("Deploying");
        yield* Result.await(deployReceivingAddress(agentId, chain.chainId));
      }
      setProgress("Preparing");
      const requested = yield* Result.await(requestSetup(agentId, chain.chainId));
      if (requested.chain.status === "set_up") {
        return Result.ok(undefined);
      }
      if (!address || !isAddressEqual(address, requested.setup.signer)) {
        return Result.err(new NotTheSignerError({ signer: requested.setup.signer }));
      }
      setProgress(`Switching to ${chain.name}`);
      yield* Result.await(
        Result.tryPromise({
          try: () => switchChainAsync({ chainId: walletChain.id }),
          catch: (cause) => new NetworkSwitchDeclinedError({ chainName: chain.name, cause }),
        }),
      );
      const signatures: Array<Hex> = [];
      for (const { step, typedData } of setupMessages(requested.setup)) {
        setProgress(`Sign message ${step} of 3`);
        signatures.push(
          yield* Result.await(
            Result.tryPromise({
              try: () => signTypedDataAsync(typedData),
              catch: (cause) => new SetupSignatureDeclinedError({ step, cause }),
            }),
          ),
        );
      }
      setProgress("Submitting");
      yield* Result.await(
        submitSetup(agentId, chain.chainId, {
          nonce: requested.setup.nonce,
          deadline: requested.setup.deadline,
          signatures,
        }),
      );
      return Result.ok(undefined);
    });
    setProgress(undefined);
    if (outcome.isErr()) {
      setError(outcome.error.message);
    }
    onChanged();
  }

  const canSetUp =
    walletChain !== undefined && (chain.status === "not_deployed" || chain.status === "deployed");

  return (
    <>
      <Item variant="muted" size="xs">
        <ItemContent className="min-w-0">
          <ItemTitle>
            {chain.name}
            <Badge variant={chain.status === "set_up" ? "secondary" : "outline"}>
              {statusLabels[chain.status]}
            </Badge>
          </ItemTitle>
          {progress ? <ItemDescription>{progress}…</ItemDescription> : null}
        </ItemContent>
        {canSetUp ? (
          <ItemActions>
            <Button
              variant="outline"
              size="sm"
              disabled={progress !== undefined}
              onClick={() => void handleSetUp()}
            >
              {progress ? <Spinner data-icon="inline-start" /> : null}
              Set up
            </Button>
          </ItemActions>
        ) : null}
      </Item>
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Couldn’t set up {chain.name}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </>
  );
}
