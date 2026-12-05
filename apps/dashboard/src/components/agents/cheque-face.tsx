import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useState } from "react";
import type { ReactNode } from "react";
import { Guilloche } from "@/components/brand/guilloche";
import { Figure } from "@/components/brand/marks";
import { SignatureStroke } from "@/components/brand/signature";
import { Panel } from "@/components/layout";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatShortDate, formatUsd, shorten } from "@/lib/format";
import { useSession } from "@/lib/queries";

export function ChequePanel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <Panel className={cn("overflow-hidden", className)}>
      <Guilloche sealTop={164} className="absolute inset-0 size-full opacity-80 dark:opacity-60" />
      <div className="pointer-events-none absolute inset-2.5 rounded-[10px] border border-guilloche" />
      <div className="relative flex h-full flex-col justify-between gap-6 p-7 sm:p-9">
        {children}
      </div>
    </Panel>
  );
}

export function ChequeDate() {
  const [today] = useState(() => new Date());
  return (
    <time
      dateTime={today.toISOString().slice(0, 10)}
      className="text-xs text-muted-foreground tabular-nums"
    >
      {formatShortDate(today)}
    </time>
  );
}

export function BalanceFigure({
  value,
  loading,
  incomplete,
}: {
  value: number;
  loading: boolean;
  incomplete: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      {loading ? (
        <Skeleton className="h-[88px] w-72 max-w-full" />
      ) : (
        <Figure className="text-[clamp(3.25rem,7vw,5.5rem)] leading-none font-normal">
          {formatUsd(value)}
        </Figure>
      )}
      <div className="h-px w-full max-w-xl bg-ink/25" />
      {incomplete && !loading ? (
        <p className="text-[13px] text-muted-foreground">
          Part of this Balance couldn’t be read just now, so it may be higher. It refreshes on its
          own.
        </p>
      ) : null}
    </div>
  );
}

export function ChequeFooter({ agentId }: { agentId: string | undefined }) {
  return (
    <div className="flex flex-col gap-6 pt-1 sm:flex-row sm:items-end sm:justify-between">
      <SignerLine />
      <Link
        to="/withdraw"
        search={agentId ? { agent: agentId } : {}}
        className={cn(
          buttonVariants({ size: "lg" }),
          "h-11 shrink-0 self-end px-5 text-[15px] active:scale-[0.98] max-sm:w-full",
        )}
      >
        Withdraw
      </Link>
    </div>
  );
}

function SignerLine() {
  const session = useSession();
  const signer = session.data?.isOk() ? session.data.value?.signer : undefined;
  return (
    <div className="flex w-full flex-col gap-1.5 sm:max-w-[17rem]">
      <div className="flex flex-col">
        {signer ? <SignatureStroke address={signer} className="-mb-1" /> : null}
        <div aria-hidden className="h-px w-full bg-ink/40" />
      </div>
      <span className="text-[11px] whitespace-nowrap text-muted-foreground">
        Signer {signer ? <span className="micr text-ink">{shorten(signer)}</span> : null}
      </span>
    </div>
  );
}
