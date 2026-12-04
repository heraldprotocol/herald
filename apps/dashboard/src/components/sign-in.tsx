import { Turnstile } from "@marsidev/react-turnstile";
import type { TurnstileInstance } from "@marsidev/react-turnstile";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { Result, TaggedError } from "better-result";
import { InfoIcon, TriangleAlertIcon } from "lucide-react";
import { useRef, useState } from "react";
import { createSiweMessage } from "viem/siwe";
import { useAccount, useSignMessage } from "wagmi";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { requestNonce, signIn } from "@/lib/relayer";
import type { Provider } from "@/lib/relayer";

const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

const messageLifetimeMs = 5 * 60_000;

class SignatureDeclinedError extends TaggedError("SignatureDeclinedError")<{
  cause: unknown;
  message: string;
}> {
  constructor(args: { cause: unknown }) {
    super({ ...args, message: "The wallet didn't sign the message. Try again." });
  }
}

export function SignIn({
  onSignedIn,
}: {
  onSignedIn: (signedIn: { provider: Provider; apiKey?: string | undefined }) => void;
}) {
  const { address, chainId, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const turnstile = useRef<TurnstileInstance>(null);
  const [turnstileToken, setTurnstileToken] = useState<string>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function handleSignIn() {
    if (!address || chainId === undefined || !turnstileToken) {
      return;
    }
    setPending(true);
    setError(undefined);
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
    outcome.match({
      ok: onSignedIn,
      err: (failure) => setError(failure.message),
    });
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Sign up or sign in</CardTitle>
        <CardDescription>
          Connect a wallet and sign one message. That wallet becomes your Signer, the only key that
          can withdraw your Agents’ funds.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Alert variant="destructive">
          <TriangleAlertIcon />
          <AlertTitle>If you lose this wallet’s key, you lose your Agents’ funds</AlertTitle>
          <AlertDescription>
            Payments land in Receiving Addresses that only your Signer controls. Nobody, Herald
            included, can recover them or change the Signer.
          </AlertDescription>
        </Alert>
        <Alert>
          <InfoIcon />
          <AlertTitle>Use a wallet with a private key</AlertTitle>
          <AlertDescription>
            MetaMask, Rabby or a hardware wallet work. Smart-contract wallets such as Safe, Coinbase
            Smart Wallet and other ERC-4337 accounts, and passkeys, can’t be Signers.
          </AlertDescription>
        </Alert>
        <ConnectButton showBalance={false} chainStatus="none" />
        {turnstileSiteKey ? (
          <Turnstile
            ref={turnstile}
            siteKey={turnstileSiteKey}
            onSuccess={setTurnstileToken}
            onExpire={() => setTurnstileToken(undefined)}
            onError={() => setTurnstileToken(undefined)}
          />
        ) : (
          <Alert variant="destructive">
            <AlertTitle>Turnstile isn’t configured</AlertTitle>
            <AlertDescription>Set VITE_TURNSTILE_SITE_KEY to enable signup.</AlertDescription>
          </Alert>
        )}
        {error ? (
          <Alert variant="destructive">
            <AlertTitle>Couldn’t sign in</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
      <CardFooter>
        <Button
          className="w-full"
          disabled={!isConnected || !turnstileToken || pending}
          onClick={() => void handleSignIn()}
        >
          {pending ? <Spinner data-icon="inline-start" /> : null}
          Sign in with Ethereum
        </Button>
      </CardFooter>
    </Card>
  );
}
