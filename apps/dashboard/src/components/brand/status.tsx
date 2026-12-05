import { cn } from "cn";
import type { TransferStatus, WithdrawalView } from "@/lib/relayer";

type Tone = "neutral" | "active" | "success" | "danger" | "muted";

export type StatusFace = { tone: Tone; label: string };

const toneClass: Record<Tone, string> = {
  neutral: "text-ink border-ink/30",
  active: "text-link border-link/40",
  success: "text-success border-success/40",
  danger: "text-destructive border-destructive/40",
  muted: "text-muted-foreground border-muted-foreground/40",
};

function Glyph({ tone }: { tone: Tone }) {
  if (tone === "success") {
    return (
      <svg aria-hidden viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor">
        <path d="m2.5 6.2 2.3 2.3 4.7-5" strokeWidth={1.6} strokeLinecap="round" />
      </svg>
    );
  }
  if (tone === "danger") {
    return (
      <svg aria-hidden viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor">
        <path d="m3 3 6 6M9 3 3 9" strokeWidth={1.6} strokeLinecap="round" />
      </svg>
    );
  }
  if (tone === "active") {
    return (
      <span aria-hidden className="flex size-3 items-center justify-center">
        <span className="size-2 rounded-full bg-current ring-[2.5px] ring-current/25" />
      </span>
    );
  }
  if (tone === "muted") {
    return (
      <svg aria-hidden viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor">
        <circle cx="6" cy="6" r="4.2" strokeWidth={1.4} />
        <path d="M3.2 8.8 8.8 3.2" strokeWidth={1.4} />
      </svg>
    );
  }
  return (
    <svg aria-hidden viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor">
      <circle cx="6" cy="6" r="4.2" strokeWidth={1.4} strokeDasharray="2 1.6" />
    </svg>
  );
}

export function StatusMark({
  tone,
  label,
  className,
}: {
  tone: Tone;
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap",
        toneClass[tone].split(" ")[0],
        className,
      )}
    >
      <Glyph tone={tone} />
      {label}
    </span>
  );
}

export function Stamp({
  tone,
  label,
  className,
}: {
  tone: Tone;
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex -rotate-[8deg] items-center rounded-[5px] border-2 px-2.5 py-1 font-mono text-[11px] font-bold tracking-[0.18em] uppercase outline outline-1 outline-offset-2 outline-current/30 motion-safe:animate-[stamp-in_360ms_var(--ease-out-expo)_both]",
        toneClass[tone],
        className,
      )}
    >
      {label}
    </span>
  );
}

export function withdrawalStatus(withdrawal: WithdrawalView): StatusFace {
  const total = withdrawal.transfers.length;
  const delivered = withdrawal.transfers.filter(
    (transfer) => transfer.status === "delivered",
  ).length;
  switch (withdrawal.status) {
    case "awaiting_approval":
      return { tone: "neutral", label: "Awaiting approval" };
    case "processing":
      return { tone: "active", label: `Processing (${withdrawal.transfersEnded}/${total})` };
    case "completed":
      return delivered < total
        ? { tone: "success", label: `Completed (${delivered}/${total})` }
        : { tone: "success", label: "Completed" };
    case "failed":
      return { tone: "danger", label: "Failed" };
    case "expired":
      return { tone: "muted", label: "Expired" };
  }
}

export function transferStatus(status: TransferStatus): StatusFace {
  switch (status) {
    case "pending":
      return { tone: "neutral", label: "Pending" };
    case "submitted":
      return { tone: "active", label: "Submitted" };
    case "delivered":
      return { tone: "success", label: "Delivered" };
    case "failed":
      return { tone: "danger", label: "Failed" };
  }
}
