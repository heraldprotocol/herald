import { Outlet, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { TriangleAlertIcon } from "lucide-react";
import { useEffect } from "react";
import { Guilloche } from "@/components/brand/guilloche";
import { Header } from "@/components/shell/header";
import { api } from "@/lib/api";
import { fetchSignedIn } from "@/lib/deployment";
import { fixtureMode } from "@/lib/flags";
import { keys, useDeployment, useSession } from "@/lib/queries";

export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context, location }) => {
    const signedIn =
      typeof window === "undefined"
        ? await fetchSignedIn()
        : await context.queryClient
            .ensureQueryData({ queryKey: keys.session, queryFn: api.session })
            .then((session) => !session.isOk() || session.value !== undefined);
    if (!signedIn) {
      redirect({ to: "/sign-in", search: { redirect: location.href }, throw: true });
    }
  },
  component: AppLayout,
});

function AppLayout() {
  const deployment = useDeployment();
  const session = useSession();
  const navigate = useNavigate();
  const provider = session.data?.isOk() ? session.data.value : undefined;
  const signedOut = session.data?.isOk() === true && session.data.value === undefined;

  useEffect(() => {
    if (signedOut) {
      void navigate({ to: "/sign-in", search: { redirect: window.location.pathname } });
    }
  }, [signedOut, navigate]);

  const paused = deployment.environment === "mainnet" && !deployment.mainnetEnabled;

  return (
    <div className="flex min-h-svh flex-col">
      <Header provider={provider} />
      {fixtureMode ? (
        <p className="border-b border-dashed border-ink/25 bg-secondary/60 px-5 py-1.5 text-center text-xs text-muted-foreground">
          Fixture data for design review. Nothing on this page is real.
        </p>
      ) : null}
      {deployment.environment === "mainnet" && !paused ? (
        <p className="flex items-center justify-center gap-1.5 border-b border-warning/45 bg-card px-5 py-2 text-center text-[13px] font-medium text-warning">
          <TriangleAlertIcon aria-hidden className="size-3.5 shrink-0" />
          Unaudited contracts. Use demo amounts only.
        </p>
      ) : null}
      {paused ? <Paused /> : <Outlet />}
    </div>
  );
}

function Paused() {
  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-1 items-center px-5 py-16 sm:px-8">
      <div className="relative w-full overflow-hidden rounded-xl border border-border bg-card px-8 py-16 sm:px-14">
        <Guilloche className="absolute inset-0 size-full opacity-70" />
        <div className="relative flex max-w-lg flex-col gap-3">
          <h1 className="font-heading text-[2rem] leading-tight font-medium text-ink">
            Mainnet is paused
          </h1>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            Herald has turned mainnet off for now, so mainnet Withdrawals are stopped. Your Agents’
            Balances stay in their Receiving Addresses, and only your Signer controls them. Testnet
            keeps working.
          </p>
          <a
            className="mt-2 w-fit text-sm font-semibold text-link hover:underline"
            href="https://testnet.heraldprotocol.xyz"
          >
            Open the testnet dashboard
          </a>
        </div>
      </div>
    </main>
  );
}
