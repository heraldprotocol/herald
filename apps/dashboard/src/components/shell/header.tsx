import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { LogOutIcon, TriangleAlertIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { getAddress, isAddressEqual } from "viem";
import { useAccount } from "wagmi";
import { Wordmark } from "@/components/brand/wordmark";
import { CopyButton } from "@/components/brand/marks";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { shorten } from "@/lib/format";
import type { Provider } from "@/lib/relayer";
import { keys, useEnvironment } from "@/lib/queries";

const tabs = [
  { to: "/", label: "Overview", exact: true },
  { to: "/agents", label: "Agents", exact: false },
  { to: "/payments", label: "Payments", exact: false },
  { to: "/withdraw", label: "Withdraw", exact: false },
  { to: "/api-keys", label: "API keys", exact: false },
] as const;

const otherDashboard = {
  mainnet: "https://testnet.heraldprotocol.xyz",
  testnet: "https://app.heraldprotocol.xyz",
};

export function Header({ provider }: { provider: Provider | undefined }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-md">
      <div className="mx-auto grid h-16 w-full max-w-[1200px] grid-cols-[1fr_auto] items-center gap-4 px-5 sm:px-8 lg:grid-cols-[1fr_auto_1fr]">
        <Link
          to="/"
          className="flex w-fit items-center rounded-md text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Wordmark className="h-7 w-auto" />
        </Link>
        <Tabs className="hidden lg:flex" />
        <div className="flex items-center justify-end gap-2">
          <EnvironmentBadge />
          {provider ? <Profile provider={provider} /> : null}
        </div>
      </div>
      <Tabs rail className="-mb-px flex overflow-x-auto px-3 [scrollbar-width:none] lg:hidden" />
    </header>
  );
}

function Tabs({ className, rail = false }: { className?: string; rail?: boolean }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const nav = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const element = nav.current;
    if (!rail || !element) {
      return;
    }
    const measure = () => {
      const overflow = element.scrollWidth - element.clientWidth;
      setEdges({
        start: overflow > 1 && element.scrollLeft > 1,
        end: overflow > 1 && element.scrollLeft < overflow - 1,
      });
    };
    measure();
    element.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      element.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [rail]);

  useEffect(() => {
    const element = nav.current;
    if (!rail || !element || element.scrollWidth <= element.clientWidth) {
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.querySelector("[data-status=active]")?.scrollIntoView({
      inline: "center",
      block: "nearest",
      behavior: reduced ? "auto" : "smooth",
    });
  }, [rail, pathname]);

  return (
    <nav
      ref={nav}
      aria-label="Dashboard"
      className={cn(
        "items-stretch gap-1 self-stretch",
        edges.start &&
          edges.end &&
          "[mask-image:linear-gradient(to_right,transparent,#000_2.5rem,#000_calc(100%-2.5rem),transparent)]",
        edges.start &&
          !edges.end &&
          "[mask-image:linear-gradient(to_right,transparent,#000_2.5rem)]",
        !edges.start &&
          edges.end &&
          "[mask-image:linear-gradient(to_right,#000_calc(100%-2.5rem),transparent)]",
        className,
      )}
    >
      {tabs.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          activeOptions={{ exact: tab.exact, includeSearch: false }}
          className="group relative flex h-12 items-center rounded-md px-3 text-[15px] font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[status=active]:text-ink lg:h-16"
        >
          {tab.label}
          <span
            aria-hidden
            className="absolute inset-x-3 bottom-0 h-0.5 origin-center scale-x-0 rounded-full bg-ink transition-transform duration-300 ease-[var(--ease-out-quint)] group-data-[status=active]:scale-x-100"
          />
        </Link>
      ))}
    </nav>
  );
}

function EnvironmentBadge() {
  const environment = useEnvironment();
  const label = environment === "mainnet" ? "Mainnet" : "Testnet";
  const other = environment === "mainnet" ? "testnet" : "mainnet";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <a
            href={otherDashboard[environment]}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
              environment === "mainnet"
                ? "border-ink/20 bg-ink text-background hover:bg-ink/90"
                : "border-ink/20 text-ink hover:bg-accent",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "size-1.5 rounded-full",
                environment === "mainnet" ? "bg-success" : "border border-current",
              )}
            />
            {label}
          </a>
        }
      />
      <TooltipContent>Open the {other} dashboard</TooltipContent>
    </Tooltip>
  );
}

function Profile({ provider }: { provider: Provider }) {
  const { address } = useAccount();
  const { theme, setTheme } = useTheme();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const mismatch = address !== undefined && !isAddressEqual(address, getAddress(provider.signer));

  async function signOut() {
    await api.signOut();
    queryClient.setQueryData(keys.session, undefined);
    queryClient.clear();
    await navigate({ to: "/sign-in" });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-2 rounded-full border border-border bg-card p-[3px] text-sm font-medium whitespace-nowrap text-ink transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:bg-accent xl:pr-3",
          mismatch && "pr-2.5",
        )}
        aria-label={`Profile, Signer ${shorten(provider.signer)}`}
      >
        <SignerSeal address={provider.signer} />
        <span aria-hidden className="micr hidden text-[13px] xl:inline">
          {shorten(provider.signer)}
        </span>
        {mismatch ? (
          <TriangleAlertIcon
            className="size-4 text-warning"
            aria-label="Wallet isn't your Signer"
          />
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-1 py-2">
            <span className="text-xs font-normal text-muted-foreground">Signer</span>
            <span className="flex items-center justify-between gap-2">
              <span className="micr text-[13px] text-ink">{shorten(provider.signer, 8, 6)}</span>
              <CopyButton value={provider.signer} label="Copy Signer address" />
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        {mismatch ? (
          <div className="mx-1.5 mb-1.5 rounded-md border border-warning/45 px-2.5 py-2 text-xs leading-relaxed text-warning">
            Your wallet is connected as {shorten(address ?? "")}. Only your Signer can approve a
            Withdrawal, so switch accounts in your wallet first.
          </div>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
            Theme
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={theme ?? "system"}
            onValueChange={(value) => setTheme(String(value))}
          >
            <DropdownMenuRadioItem value="system">System</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void signOut()}>
          <LogOutIcon />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SignerSeal({ address }: { address: string }) {
  const seed = Number.parseInt(address.slice(2, 10), 16);
  const rings = [0, 1, 2, 3].map((index) =>
    Math.min(13, 3.5 + ((seed >> (index * 3)) % 4) + index * 2.4),
  );
  return (
    <svg aria-hidden viewBox="0 0 28 28" className="size-7 rounded-full bg-ink text-background">
      {rings.map((radius) => (
        <circle
          key={radius}
          cx="14"
          cy="14"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={0.7}
          opacity={0.8}
        />
      ))}
      <circle cx="14" cy="14" r="2" fill="currentColor" />
    </svg>
  );
}
