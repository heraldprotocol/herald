import type { Result } from "better-result";
import { useEffect, useEffectEvent, useState } from "react";
import { api } from "@/lib/api";
import type { RelayerError, WithdrawalPlan, WithdrawalQuote } from "@/lib/relayer";

const quoteDelayMs = 500;

export type Estimate =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ok"; quote: WithdrawalQuote }
  | { state: "failed"; message: string };

type Answer = { key: string; outcome: Result<WithdrawalQuote, RelayerError> };

export function useEstimate(input: {
  agentId: string;
  plan: WithdrawalPlan | undefined;
  enabled: boolean;
}): Estimate {
  const { agentId, plan, enabled } = input;
  const key =
    enabled && plan
      ? JSON.stringify([
          agentId,
          plan.destination.chainId,
          plan.destination.token,
          plan.recipient,
          plan.amount ?? "max",
        ])
      : undefined;
  const [answer, setAnswer] = useState<Answer>();
  const ask = useEffectEvent(async (asked: string, signal: AbortSignal) => {
    if (plan === undefined) {
      return;
    }
    const outcome = await api.quote(agentId, plan, signal);
    if (!signal.aborted) {
      setAnswer({ key: asked, outcome });
    }
  });

  useEffect(() => {
    if (key === undefined) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void ask(key, controller.signal);
    }, quoteDelayMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key]);

  if (key === undefined) {
    return { state: "idle" };
  }
  if (answer?.key !== key) {
    return { state: "loading" };
  }
  return answer.outcome.match({
    ok: (quote): Estimate => ({ state: "ok", quote }),
    err: (error): Estimate => ({ state: "failed", message: error.message }),
  });
}
