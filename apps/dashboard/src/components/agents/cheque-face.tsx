import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useId } from "react";
import type { ReactNode } from "react";
import { CopyButton, Figure, Micr } from "@/components/brand/marks";
import { Panel } from "@/components/layout";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatUsd } from "@/lib/format";

const withdrawClass = "h-11 shrink-0 px-5 text-[15px] active:scale-[0.98] max-sm:w-full";

export function BalancePanel({
  control,
  value,
  loading,
  incomplete,
  address,
  fullAddress = false,
  agentId,
}: {
  control: ReactNode;
  value: number;
  loading: boolean;
  incomplete: boolean;
  address: string | undefined;
  fullAddress?: boolean;
  agentId: string | undefined;
}) {
  const emptyId = useId();
  return (
    <Panel className="flex flex-col justify-between gap-8 p-6">
      <div className="flex flex-col gap-6">
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 className="font-heading text-[1.25rem] leading-tight font-medium tracking-[-0.01em] text-ink">
            Balance
          </h2>
          {control}
        </div>
        <div className="flex flex-col gap-2 border-b border-ink/15 pb-5">
          {loading ? (
            <Skeleton className="h-[88px] w-72 max-w-full" />
          ) : (
            <Figure className="text-[clamp(3.25rem,7vw,5.5rem)] leading-none font-normal">
              {formatUsd(value)}
            </Figure>
          )}
          {incomplete && !loading ? (
            <p className="text-[13px] text-muted-foreground">
              Part of this Balance couldn’t be read, so it may be higher.
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        {address ? <AddressLine address={address} full={fullAddress} /> : <span />}
        {value < 1 && !loading ? (
          <div className="flex shrink-0 flex-col gap-1.5 sm:items-end">
            <Button size="lg" disabled aria-describedby={emptyId} className={withdrawClass}>
              Withdraw
            </Button>
            <p id={emptyId} className="text-[13px] text-muted-foreground">
              Nothing to withdraw yet.
            </p>
          </div>
        ) : (
          <Link
            to="/withdraw"
            search={agentId ? { agent: agentId } : {}}
            className={cn(buttonVariants({ size: "lg" }), withdrawClass)}
          >
            Withdraw
          </Link>
        )}
      </div>
    </Panel>
  );
}

function AddressLine({ address, full }: { address: string; full: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs text-muted-foreground">Address</span>
      <span className="flex min-w-0 items-center gap-1">
        {full ? (
          <>
            <Micr value={address} short={false} className="text-[15px] max-xl:hidden" />
            <Micr value={address} className="text-[15px] xl:hidden" />
          </>
        ) : (
          <Micr value={address} className="text-[15px]" />
        )}
        <CopyButton value={address} label="Copy Address">
          Copy
        </CopyButton>
      </span>
    </div>
  );
}
