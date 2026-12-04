import { useState } from "react";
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
import { signOut } from "@/lib/relayer";
import type { Provider } from "@/lib/relayer";

export function SignedIn({
  provider,
  onSignedOut,
}: {
  provider: Provider;
  onSignedOut: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function handleSignOut() {
    setPending(true);
    setError(undefined);
    const outcome = await signOut();
    setPending(false);
    outcome.match({
      ok: onSignedOut,
      err: (failure) => setError(failure.message),
    });
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Signed in</CardTitle>
        <CardDescription>Your Signer</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="font-mono text-sm break-all">{provider.signer}</p>
        {error ? (
          <Alert variant="destructive">
            <AlertTitle>Couldn’t sign out</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
      <CardFooter>
        <Button variant="outline" disabled={pending} onClick={() => void handleSignOut()}>
          {pending ? <Spinner data-icon="inline-start" /> : null}
          Sign out
        </Button>
      </CardFooter>
    </Card>
  );
}
