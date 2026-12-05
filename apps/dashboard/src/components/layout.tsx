import { cn } from "cn";
import { TriangleAlertIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

export function Page({ className, ...props }: ComponentProps<"main">) {
  return (
    <main
      className={cn(
        "mx-auto flex w-full max-w-[1200px] flex-col gap-12 px-5 pt-10 pb-24 sm:px-8 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300",
        className,
      )}
      {...props}
    />
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex max-w-2xl flex-col gap-2">
        <h1 className="font-heading text-[2rem] leading-tight font-medium tracking-[-0.02em] text-ink">
          {title}
        </h1>
        {description ? (
          <p className="text-[15px] leading-relaxed text-pretty text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Section({
  title,
  aside,
  actions,
  children,
  className,
  id,
}: {
  title: ReactNode;
  aside?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section aria-labelledby={id} className={cn("flex flex-col gap-4", className)}>
      <div className="flex min-h-9 items-end justify-between gap-4">
        <h2
          id={id}
          className="flex items-baseline gap-2.5 font-heading text-[1.25rem] leading-tight font-medium tracking-[-0.01em] text-ink"
        >
          {title}
          {aside ? (
            <span className="font-sans text-sm font-normal tracking-normal text-muted-foreground tabular-nums">
              {aside}
            </span>
          ) : null}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Panel({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "relative rounded-xl border border-border bg-card text-card-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function Soon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border border-dashed border-ink/30 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Notice({
  tone = "neutral",
  title,
  children,
  action,
  className,
}: {
  tone?: "neutral" | "warning" | "danger";
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex flex-col gap-3 rounded-xl border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between",
        tone === "neutral" && "border-border bg-card",
        tone === "warning" && "border-warning/45 bg-card",
        tone === "danger" && "border-destructive/40 bg-destructive/6",
        className,
      )}
    >
      <div className="flex flex-col gap-0.5">
        <p
          className={cn(
            "flex items-center gap-1.5 text-sm font-semibold",
            tone === "warning" && "text-warning",
            tone === "danger" && "text-destructive",
            tone === "neutral" && "text-ink",
          )}
        >
          {tone === "warning" ? (
            <TriangleAlertIcon aria-hidden className="size-4 shrink-0" />
          ) : null}
          {title}
        </p>
        {children ? <div className="text-sm text-muted-foreground">{children}</div> : null}
      </div>
      {action}
    </div>
  );
}
