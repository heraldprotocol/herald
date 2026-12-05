import { Turnstile } from "@marsidev/react-turnstile";
import type { TurnstileInstance } from "@marsidev/react-turnstile";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Result, TaggedError } from "better-result";
import { cn } from "cn";
import { CheckIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { createSiweMessage } from "viem/siwe";
import { useAccount, useSignMessage } from "wagmi";
import { Guilloche } from "@/components/brand/guilloche";
import { CopyButton } from "@/components/brand/marks";
import { Wordmark } from "@/components/brand/wordmark";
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

const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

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
      <header className="mx-auto flex h-16 w-full max-w-[1200px] items-center px-5 sm:px-8">
        <Wordmark className="h-7 w-auto text-ink" />
      </header>
      <main className="mx-auto grid w-full max-w-[1200px] flex-1 content-center items-start gap-6 px-5 pt-6 pb-20 sm:px-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-10">
        <Intro />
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

const promises = [
  {
    title: "Create an Agent",
    body: "It gets an Agent name and one Receiving Address that works on every chain.",
  },
  {
    title: "Accept Payments",
    body: "Add one accepts() call to your x402 server. Buyers pay on whichever chain they use, and it all counts in one Balance.",
  },
  {
    title: "Withdraw",
    body: "Move the Balance into one token on one chain with one Approval. Herald pays the gas.",
  },
];

function Intro() {
  return (
    <Panel className="hidden overflow-hidden lg:order-first lg:block">
      <Guilloche seal={false} className="absolute inset-0 size-full opacity-90 dark:opacity-60" />
      <div className="pointer-events-none absolute inset-2.5 rounded-[10px] border border-guilloche" />
      <div className="relative flex flex-col gap-9 p-10">
        <p className="max-w-md font-heading text-[2.5rem] leading-[1.08] font-medium tracking-[-0.02em] text-balance text-ink">
          Get paid on any supported chain. Withdraw with one signature.
        </p>
        <ul className="flex max-w-md flex-col gap-5">
          {promises.map((promise) => (
            <li key={promise.title} className="flex flex-col gap-1">
              <span className="font-heading text-[17px] leading-6 text-ink italic">
                {promise.title}.
              </span>
              <span className="text-sm leading-relaxed text-pretty text-muted-foreground">
                {promise.body}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2 pt-2">
          <span className="text-xs text-muted-foreground">Pay to the order of</span>
          <span className="font-heading text-2xl text-ink italic">agent001.xhrld.eth</span>
          <div className="h-px w-full bg-ink/25" />
          <span className="flex items-baseline justify-between gap-4 text-xs text-muted-foreground">
            <span>Agent name, one Receiving Address on every chain</span>
            <span>Signed by your wallet</span>
          </span>
        </div>
      </div>
    </Panel>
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
          Your server sends it to Herald’s Facilitator. This is the only time Herald shows it, so
          store it in your server’s secrets now.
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
  const { address, chainId, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const turnstile = useRef<TurnstileInstance>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | undefined>(
    fixtureMode ? "fixture" : undefined,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const connected = fixtureMode || isConnected;
  const verified = turnstileToken !== undefined;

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
    if (!address || chainId === undefined || !turnstileToken) {
      setPending(false);
      return;
    }
    const outcome = await Result.gen(async function* () {
      const nonce = yield* Result.await(requestNonce());
      const now = new Date();
      const message = createSiweMessage({
        domain: window.location.host,
        address,
        statement: "Sign in to Herald with this wallet as your Signer.",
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
      return Result.ok(yield* Result.await(signIn({ message, signature, turnstileToken })));
    });
    setPending(false);
    setTurnstileToken(undefined);
    turnstile.current?.reset();
    outcome.match({ ok: onSignedIn, err: (failure) => setError(failure.message) });
  }

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-heading text-[2rem] leading-tight font-medium tracking-[-0.02em] text-ink">
        Sign in to Herald
      </h1>
      <Panel className="flex flex-col p-2">
        <Step number={1} done={connected} title="Connect your wallet">
          <p>
            This wallet becomes your Signer, the only key that can withdraw your Agents’ Balances.
            Use one with a private key, such as MetaMask, Rabby or a hardware wallet.
          </p>
          {fixtureMode ? (
            <span className="micr text-[13px] text-ink">{shorten(fixtures.signerAddress)}</span>
          ) : (
            <ConnectButton showBalance={false} chainStatus="none" accountStatus="address" />
          )}
        </Step>
        <Step number={2} done={verified} title="Prove you’re a person">
          {fixtureMode ? (
            <p>Skipped in fixture mode.</p>
          ) : turnstileSiteKey ? (
            <Turnstile
              ref={turnstile}
              siteKey={turnstileSiteKey}
              options={{ size: "flexible" }}
              onSuccess={setTurnstileToken}
              onExpire={() => setTurnstileToken(undefined)}
              onError={() => setTurnstileToken(undefined)}
            />
          ) : (
            <p className="text-destructive">
              Turnstile isn’t configured. Set VITE_TURNSTILE_SITE_KEY.
            </p>
          )}
        </Step>
        <Step number={3} done={false} title="Sign one message" last>
          <p>
            Signing in costs no gas. The first time, Herald also creates your API key and shows it
            once.
          </p>
          <Button
            size="lg"
            className="h-11 w-full sm:w-fit sm:px-6"
            disabled={!connected || !verified || pending}
            onClick={() => void handleSignIn()}
          >
            {pending ? <Spinner data-icon="inline-start" /> : null}
            {pending ? "Waiting for your wallet…" : "Sign in with Ethereum"}
          </Button>
        </Step>
      </Panel>
      {error ? (
        <Notice tone="danger" title="Couldn’t sign you in">
          {error}
        </Notice>
      ) : null}
      <Notice
        tone="warning"
        title="Lose this wallet’s key and you lose access to your Agents’ Balances"
      >
        Nobody, Herald included, can recover them or change your Signer. Smart-contract wallets such
        as Safe, Coinbase Smart Wallet and passkeys can’t be Signers.
      </Notice>
    </div>
  );
}

function Step({
  number,
  done,
  title,
  last = false,
  children,
}: {
  number: number;
  done: boolean;
  title: string;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="relative grid grid-cols-[2rem_1fr] gap-x-4 px-5 py-5">
      {last ? null : (
        <span aria-hidden className="absolute top-14 bottom-0 left-[2.25rem] w-px bg-border" />
      )}
      <span
        className={cn(
          "relative flex size-8 items-center justify-center rounded-full border text-sm font-semibold transition-colors duration-300",
          done ? "border-ink bg-ink text-background" : "border-ink/30 bg-card text-ink",
        )}
      >
        {done ? <CheckIcon className="size-4" /> : number}
        <span className="sr-only">{done ? ", done" : ""}</span>
      </span>
      <div className="flex flex-col gap-3 pt-1">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        <div className="flex flex-col gap-3 text-sm leading-relaxed text-muted-foreground">
          {children}
        </div>
      </div>
    </section>
  );
}
