import { cn } from "cn";
import { Spinner } from "@/components/ui/spinner";
import type { Run, Step, StepState, StepStatus, SubStep } from "@/components/withdraw/run";
import { chainLabel } from "@/components/withdraw/view";

const statusWord: Record<StepStatus, string> = {
  pending: "Not started",
  running: "In progress",
  done: "Done",
  failed: "Failed",
};

function subLabel(sub: SubStep, chainId: number): string {
  if (sub === "deploy") {
    return "Herald deploys your Receiving Address";
  }
  if (sub === "switch") {
    return `Switch your wallet to ${chainLabel(chainId)}`;
  }
  if (sub === "submit") {
    return "Herald submits the setup";
  }
  return `Sign setup message ${sub} of 3`;
}

function subStatus(
  step: Extract<Step, { kind: "setup" }>,
  state: StepState | undefined,
  sub: SubStep,
) {
  if (!state || state.status === "pending") {
    return "pending";
  }
  if (state.status === "done") {
    return "done";
  }
  const index = step.subSteps.indexOf(sub);
  const at = state.current === undefined ? 0 : step.subSteps.indexOf(state.current);
  if (index < at) {
    return "done";
  }
  if (index > at) {
    return "pending";
  }
  return state.status;
}

function Mark({ status, small = false }: { status: StepStatus; small?: boolean }) {
  const size = small ? "size-3.5" : "size-5";
  if (status === "running") {
    return (
      <span className={cn("flex shrink-0 items-center justify-center text-link", size)}>
        <Spinner
          aria-hidden
          aria-label={undefined}
          role={undefined}
          className={small ? "size-3" : "size-4"}
        />
      </span>
    );
  }
  if (status === "done") {
    return (
      <span
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full bg-success text-success-foreground",
          size,
        )}
      >
        <svg
          aria-hidden
          viewBox="0 0 12 12"
          className={small ? "size-2.5" : "size-3"}
          fill="none"
          stroke="currentColor"
        >
          <path d="m2.5 6.2 2.3 2.3 4.7-5" strokeWidth={1.8} strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full bg-destructive text-background",
          size,
        )}
      >
        <svg
          aria-hidden
          viewBox="0 0 12 12"
          className={small ? "size-2.5" : "size-3"}
          fill="none"
          stroke="currentColor"
        >
          <path d="m3.5 3.5 5 5M8.5 3.5l-5 5" strokeWidth={1.8} strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full border border-dashed border-ink/40",
        size,
      )}
    />
  );
}

export function StepList({ run }: { run: Run }) {
  return (
    <ol className="flex flex-col" aria-label="Withdrawal steps">
      {run.steps.map((step, index) => {
        const state = run.states[step.id];
        const status = state?.status ?? "pending";
        const last = index === run.steps.length - 1;
        return (
          <li key={step.id} className="relative flex gap-3 pb-4 last:pb-0">
            {last ? null : (
              <span
                aria-hidden
                className={cn(
                  "absolute top-6 bottom-1 left-[9.5px] w-px",
                  status === "done" ? "bg-success/50" : "bg-border",
                )}
              />
            )}
            <Mark status={status} />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-px">
              <p
                className={cn(
                  "text-sm font-medium",
                  status === "pending" ? "text-muted-foreground" : "text-ink",
                )}
              >
                {step.label}
                <span className="sr-only">, {statusWord[status]}</span>
              </p>
              {step.kind === "setup" ? (
                <ol className="flex flex-col gap-1">
                  {step.subSteps.map((sub) => {
                    const subState = subStatus(step, state, sub);
                    return (
                      <li
                        key={String(sub)}
                        className={cn(
                          "flex items-center gap-2 text-[13px]",
                          subState === "pending" ? "text-muted-foreground" : "text-foreground",
                        )}
                      >
                        <Mark status={subState} small />
                        {subLabel(sub, step.chainId)}
                        <span className="sr-only">, {statusWord[subState]}</span>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="text-[13px] text-muted-foreground">
                  One signature for every chain in this Withdrawal.
                </p>
              )}
              {state?.status === "failed" && state.error ? (
                <p role="alert" className="text-[13px] text-destructive">
                  {state.error}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
