import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Result } from "better-result";
import { useState } from "react";
import { Agents } from "@/components/agents";
import { ApiKeyOnce } from "@/components/api-key-once";
import { SignIn } from "@/components/sign-in";
import { SignedIn } from "@/components/signed-in";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { fetchSession } from "@/lib/relayer";
import type { Provider } from "@/lib/relayer";

export const Route = createFileRoute("/")({
  component: Home,
});

const sessionKey = ["session"];

function Home() {
  const queryClient = useQueryClient();
  const session = useQuery({ queryKey: sessionKey, queryFn: fetchSession });
  const [newApiKey, setNewApiKey] = useState<string>();

  function showSession(provider: Provider | undefined) {
    queryClient.setQueryData(sessionKey, Result.ok(provider));
  }

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 p-6">
      <h1 className="font-heading text-2xl font-semibold">Herald</h1>
      {session.data === undefined ? (
        <Spinner />
      ) : newApiKey ? (
        <ApiKeyOnce apiKey={newApiKey} onDone={() => setNewApiKey(undefined)} />
      ) : (
        session.data.match({
          ok: (provider) =>
            provider ? (
              <>
                <SignedIn provider={provider} onSignedOut={() => showSession(undefined)} />
                <Agents providerId={provider.id} signer={provider.signer} />
              </>
            ) : (
              <SignIn
                onSignedIn={(signedIn) => {
                  setNewApiKey(signedIn.apiKey);
                  showSession(signedIn.provider);
                }}
              />
            ),
          err: (error) => (
            <Alert variant="destructive" className="max-w-md">
              <AlertTitle>Couldn’t load your session</AlertTitle>
              <AlertDescription>{error.message}</AlertDescription>
            </Alert>
          ),
        })
      )}
    </main>
  );
}
