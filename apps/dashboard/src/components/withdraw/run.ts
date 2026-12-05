import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useSignTypedData, useSwitchChain } from "wagmi";
import { approve, setUpChain } from "@/lib/api";
import type { SetupProgress } from "@/lib/api";
import { keys } from "@/lib/queries";
import type { ChainSetup, WithdrawalView } from "@/lib/relayer";
import { chainLabel, chainsTouched } from "@/components/withdraw/view";

export type SubStep = Parameters<SetupProgress>[0];

export type StepStatus = "pending" | "running" | "done" | "failed";

export type Step =
  | { id: string; kind: "setup"; chainId: number; label: string; subSteps: Array<SubStep> }
  | { id: string; kind: "approve"; label: string };

export type StepState = { status: StepStatus; current?: SubStep | undefined; error?: string };

const approveId = "approve";

export function planSteps(withdrawal: WithdrawalView, setups: Array<ChainSetup>): Array<Step> {
  const setupSteps = chainsTouched(withdrawal).flatMap((chainId): Array<Step> => {
    const status = setups.find((setup) => setup.chainId === chainId)?.status;
    if (status === "set_up") {
      return [];
    }
    const subSteps: Array<SubStep> = [
      ...(status === "deployed" ? [] : (["deploy"] as const)),
      "switch",
      1,
      2,
      3,
      "submit",
    ];
    return [
      {
        id: `setup-${chainId}`,
        kind: "setup",
        chainId,
        label: `Set up ${chainLabel(chainId)}`,
        subSteps,
      },
    ];
  });
  return [...setupSteps, { id: approveId, kind: "approve", label: "Sign the Approval" }];
}

export type Run = {
  steps: Array<Step>;
  states: Record<string, StepState | undefined>;
  running: boolean;
  failed: boolean;
  start: () => Promise<boolean>;
};

export function useWithdrawalRun({
  agentId,
  withdrawal,
  setups,
  onApproved,
}: {
  agentId: string;
  withdrawal: WithdrawalView;
  setups: Array<ChainSetup>;
  onApproved: (approved: WithdrawalView) => void;
}): Run {
  const queryClient = useQueryClient();
  const { switchChainAsync } = useSwitchChain();
  const { signTypedDataAsync } = useSignTypedData();
  const [steps] = useState(() => planSteps(withdrawal, setups));
  const [states, setStates] = useState<Record<string, StepState | undefined>>({});
  const [running, setRunning] = useState(false);
  const done = useRef(new Set<string>());

  function mark(id: string, state: StepState) {
    if (state.status === "done") {
      done.current.add(id);
    }
    setStates((current) => ({ ...current, [id]: state }));
  }

  const wallet = {
    switchChain: (chainId: number) => switchChainAsync({ chainId }),
    sign: (typedData: Parameters<Parameters<typeof setUpChain>[2]["sign"]>[0]) =>
      signTypedDataAsync(typedData),
  };

  async function start(): Promise<boolean> {
    setRunning(true);
    for (const step of steps) {
      if (done.current.has(step.id)) {
        continue;
      }
      if (step.kind === "setup") {
        const first = step.subSteps[0];
        mark(step.id, { status: "running", current: first });
        let current = first;
        const result = await setUpChain(agentId, step.chainId, wallet, (sub) => {
          current = sub;
          mark(step.id, { status: "running", current: sub });
        });
        if (result.isErr()) {
          mark(step.id, {
            status: "failed",
            error: result.error.message,
            current,
          });
          setRunning(false);
          return false;
        }
        mark(step.id, { status: "done" });
        continue;
      }
      mark(step.id, { status: "running" });
      const result = await approve(agentId, withdrawal, (typedData) =>
        signTypedDataAsync(typedData),
      );
      if (result.isErr()) {
        mark(step.id, { status: "failed", error: result.error.message });
        setRunning(false);
        return false;
      }
      mark(step.id, { status: "done" });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.withdrawals(agentId) }),
        queryClient.invalidateQueries({ queryKey: keys.balances(agentId) }),
        queryClient.invalidateQueries({ queryKey: keys.setups(agentId) }),
      ]);
      onApproved(result.value);
    }
    setRunning(false);
    return true;
  }

  const failed = Object.values(states).some((state) => state?.status === "failed");
  return { steps, states, running, failed, start };
}
