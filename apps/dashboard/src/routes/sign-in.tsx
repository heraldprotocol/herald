import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Result, TaggedError } from "better-result";
import { useState } from "react";
import { createSiweMessage } from "viem/siwe";
import { useAccount, useDisconnect, useSignMessage } from "wagmi";
import { CopyButton } from "@/components/brand/marks";
import logo from "@/assets/brand/logo.svg?url";
import { Notice, Panel } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { fetchSignedIn } from "@/lib/deployment";
import { fixtures } from "@/lib/fixtures";
import { fixtureMode } from "@/lib/flags";
import { shorten } from "@/lib/format";
import { keys } from "@/lib/queries";
import { requestNonce, signIn } from "@/lib/relayer";
import type { Provider } from "@/lib/relayer";
import { z } from "zod";

const messageLifetimeMs = 5 * 60_000;

export const Route = createFileRoute("/sign-in")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  beforeLoad: async ({ search }) => {
    if (typeof window === "undefined" && !fixtureMode && (await fetchSignedIn())) {
      redirect({ href: safeRedirect(search.redirect), throw: true });
    }
  },
  head: () => ({ meta: [{ title: "Sign in · Herald" }] }),
  component: SignInPage,
});

function safeRedirect(value: string | undefined): string {
  return value?.startsWith("/") && !value.startsWith("//") ? value : "/";
}

class SignatureDeclinedError extends TaggedError("SignatureDeclinedError")<{
  cause: unknown;
  message: string;
}> {
  constructor(args: { cause: unknown }) {
    super({ ...args, message: "The wallet didn’t sign the message. Nothing happened. Try again." });
  }
}

function SignInPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [apiKey, setApiKey] = useState<string>();

  function finish(provider: Provider) {
    queryClient.setQueryData(keys.session, Result.ok(provider));
    void navigate({ href: safeRedirect(search.redirect) });
  }

  return (
    <div className="flex min-h-svh flex-col">
      <main className="mx-auto flex w-full max-w-[24rem] flex-1 flex-col justify-center px-5 py-16">
        {apiKey ? (
          <ApiKeyOnce
            apiKey={apiKey}
            onContinue={() => {
              const session = queryClient.getQueryData<Result<Provider | undefined, Error>>(
                keys.session,
              );
              setApiKey(undefined);
              if (session?.isOk() && session.value) {
                finish(session.value);
              }
            }}
          />
        ) : (
          <SignInSteps
            onSignedIn={(signedIn) => {
              if (signedIn.apiKey) {
                queryClient.setQueryData(keys.session, Result.ok(signedIn.provider));
                setApiKey(signedIn.apiKey);
                return;
              }
              finish(signedIn.provider);
            }}
          />
        )}
      </main>
    </div>
  );
}

function ApiKeyOnce({ apiKey, onContinue }: { apiKey: string; onContinue: () => void }) {
  const [saved, setSaved] = useState(false);
  return (
    <Panel className="flex flex-col gap-6 p-7 sm:p-9 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1">
      <div className="flex flex-col gap-2">
        <h2 className="font-heading text-[1.75rem] leading-tight font-medium text-ink">
          Your API key
        </h2>
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          Herald won’t show it again.
        </p>
      </div>
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/60 px-4 py-3">
        <code className="micr min-w-0 truncate text-[13px] tracking-[0.04em]">{apiKey}</code>
        <CopyButton value={apiKey} label="Copy API key">
          Copy
        </CopyButton>
      </div>
      <label className="flex items-center gap-2.5 text-sm text-ink">
        <Checkbox checked={saved} onCheckedChange={(checked) => setSaved(checked === true)} />
        I’ve stored this key somewhere safe
      </label>
      <Button size="lg" className="h-11" disabled={!saved} onClick={onContinue}>
        Continue to the dashboard
      </Button>
    </Panel>
  );
}

function SignInSteps({
  onSignedIn,
}: {
  onSignedIn: (signedIn: { provider: Provider; apiKey?: string | undefined }) => void;
}) {
  const { address, chainId } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const { disconnect } = useDisconnect();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function handleSignIn() {
    setPending(true);
    setError(undefined);
    if (fixtureMode) {
      await fixtures.signature();
      setPending(false);
      const provider = (await fixtures.session()).unwrapOr(undefined);
      if (provider) {
        onSignedIn({ provider, apiKey: "hrld_7Qm2c4f1a9e0b3d8e7f6a5b4c3d2e1f0a9b8c7d6" });
      }
      return;
    }
    if (!address || chainId === undefined) {
      setPending(false);
      return;
    }
    const outcome = await Result.gen(async function* () {
      const nonce = yield* Result.await(requestNonce());
      const now = new Date();
      const message = createSiweMessage({
        domain: window.location.host,
        address,
        statement: "Sign in to Herald with this wallet as the Owner of your Agents.",
        uri: window.location.origin,
        version: "1",
        chainId,
        nonce,
        issuedAt: now,
        expirationTime: new Date(now.getTime() + messageLifetimeMs),
      });
      const signature = yield* Result.await(
        Result.tryPromise({
          try: () => signMessageAsync({ message }),
          catch: (cause) => new SignatureDeclinedError({ cause }),
        }),
      );
      return Result.ok(yield* Result.await(signIn({ message, signature })));
    });
    setPending(false);
    outcome.match({ ok: onSignedIn, err: (failure) => setError(failure.message) });
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col items-center gap-6 text-center">
        <img src={logo} alt="Herald" width={56} height={56} className="size-14" />
        <h1 className="font-heading text-[2rem] leading-tight font-medium tracking-[-0.02em] text-ink">
          Sign in to Herald
        </h1>
      </div>
      {fixtureMode ? (
        <SignInButton pending={pending} address={fixtures.signerAddress} onSignIn={handleSignIn} />
      ) : (
        <ConnectButton.Custom>
          {({ account, mounted, openConnectModal }) =>
            mounted && account ? (
              <SignInButton
                pending={pending}
                address={account.address}
                onSignIn={handleSignIn}
                onDisconnect={() => disconnect()}
              />
            ) : (
              <Button size="lg" className="h-11 w-full" onClick={openConnectModal}>
                Connect wallet
              </Button>
            )
          }
        </ConnectButton.Custom>
      )}
      {error ? (
        <Notice tone="danger" title="Couldn’t sign you in">
          {error}
        </Notice>
      ) : null}
    </div>
  );
}

function SignInButton({
  pending,
  address,
  onSignIn,
  onDisconnect,
}: {
  pending: boolean;
  address: string;
  onSignIn: () => Promise<void>;
  onDisconnect?: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-muted-foreground">Wallet</span>
        <span className="flex h-11 items-center rounded-sm border border-border bg-card px-3.5 font-mono text-[14px] text-ink tabular-nums">
          {shorten(address, 8, 6)}
        </span>
      </div>
      <Button size="lg" className="h-11 w-full" disabled={pending} onClick={() => void onSignIn()}>
        {pending ? <Spinner data-icon="inline-start" /> : null}
        {pending ? "Waiting for your wallet…" : "Sign message"}
      </Button>
      <Button
        variant="ghost"
        size="lg"
        className="h-11 w-full text-muted-foreground hover:text-ink"
        disabled={pending || onDisconnect === undefined}
        onClick={onDisconnect}
      >
        Disconnect
      </Button>
    </div>
  );
}
