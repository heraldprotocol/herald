import type { Chain } from "@hrld/core/environments";
import { cn } from "cn";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { shorten } from "@/lib/format";
import { chainById, chainLogo } from "@/lib/marks";
import type { TokenMark } from "@/lib/marks";

export function ChainIcon({
  chain,
  className,
}: {
  chain: Pick<Chain, "key" | "name"> | undefined;
  className?: string;
}) {
  const logo = chain ? chainLogo(chain) : undefined;
  if (!logo) {
    return <Monogram label={chain?.name ?? "?"} className={className} />;
  }
  return (
    <img
      src={logo}
      alt=""
      width={20}
      height={20}
      className={cn("size-5 shrink-0 rounded-[5px]", className)}
    />
  );
}

export function ChainName({ chainId, className }: { chainId: number; className?: string }) {
  const chain = chainById(chainId);
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <ChainIcon chain={chain} className="size-4 rounded-[4px]" />
      <span className="truncate">{chain?.name ?? `Chain ${chainId}`}</span>
    </span>
  );
}

export function TokenIcon({
  token,
  className,
}: {
  token: Pick<TokenMark, "logo" | "symbol"> | undefined;
  className?: string;
}) {
  if (!token?.logo) {
    return <Monogram label={token?.symbol ?? "?"} className={cn("rounded-full", className)} />;
  }
  return (
    <img
      src={token.logo}
      alt=""
      width={20}
      height={20}
      className={cn("size-5 shrink-0 rounded-full", className)}
    />
  );
}

function Monogram({ label, className }: { label: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-[5px] bg-secondary font-mono text-[9px] font-semibold text-secondary-foreground uppercase",
        className,
      )}
    >
      {label.replaceAll(/[^a-z0-9]/gi, "").slice(0, 2)}
    </span>
  );
}

export function Figure({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("font-figures text-ink", className)}>{children}</span>;
}

export function CopyButton({
  value,
  label,
  className,
  children,
}: {
  value: string;
  label: string;
  className?: string;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      aria-label={children ? undefined : label}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-sm font-medium text-link transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => setCopied(true));
      }}
    >
      <span className="relative inline-flex size-3.5">
        <CopyIcon
          className={cn(
            "absolute inset-0 size-3.5 transition-[opacity,scale] duration-200 ease-out",
            copied && "scale-50 opacity-0",
          )}
        />
        <CheckIcon
          className={cn(
            "absolute inset-0 size-3.5 transition-[opacity,scale] duration-200 ease-out",
            !copied && "scale-50 opacity-0",
          )}
        />
      </span>
      {children}
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}

export function Micr({
  value,
  short = true,
  className,
}: {
  value: string;
  short?: boolean;
  className?: string;
}) {
  const shown = short ? shorten(value) : value;
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span className={cn("micr text-ink tabular-nums", className)}>{shown}</span>}
      />
      <TooltipContent className="font-mono text-xs">{value}</TooltipContent>
    </Tooltip>
  );
}

export function ExplorerLink({
  explorer,
  hash,
  className,
}: {
  explorer: string | null | undefined;
  hash: string | null | undefined;
  className?: string;
}) {
  if (!hash) {
    return <span className="text-muted-foreground">Not sent yet</span>;
  }
  if (!explorer) {
    return <span className="micr text-xs">{shorten(hash)}</span>;
  }
  return (
    <a
      href={`${explorer}/tx/${hash}`}
      target="_blank"
      rel="noreferrer"
      className={cn(
        "micr inline-flex items-center gap-1 text-xs text-link hover:underline",
        className,
      )}
    >
      {shorten(hash)}
      <span className="sr-only">(opens the block explorer)</span>
      <svg aria-hidden viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor">
        <path d="M4 2.5h5.5V8M9.5 2.5 3 9" strokeWidth={1.2} strokeLinecap="round" />
      </svg>
    </a>
  );
}
