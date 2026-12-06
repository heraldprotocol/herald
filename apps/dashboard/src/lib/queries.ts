import type { Environment } from "@hrld/core/environments";
import { keepPreviousData, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { api } from "@/lib/api";
import type {
  Agent,
  Balance,
  Payment,
  PaymentRange,
  PaymentScope,
  WithdrawalStatus,
  WithdrawalView,
} from "@/lib/relayer";
import { chainById, isTestnetChain } from "@/lib/marks";

const root = getRouteApi("__root__");

export function useDeployment() {
  return root.useLoaderData();
}

export function useEnvironment(): Environment {
  return useDeployment().environment;
}

function inEnvironment(chainId: number, environment: Environment): boolean {
  return (
    chainById(chainId) !== undefined && isTestnetChain(chainId) === (environment === "testnet")
  );
}

export const keys = {
  session: ["session"],
  agents: ["agents"],
  balances: (agentId: string) => ["balances", agentId],
  payments: (agentId: string) => ["payments", agentId],
  paymentsPages: ["payments-page"],
  paymentsPage: (scope: PaymentScope, range: PaymentRange, cursor: string | undefined) => [
    "payments-page",
    scope.environment,
    scope.agentId ?? "all",
    range.from,
    range.to,
    range.timeZone,
    cursor ?? "first",
  ],
  paymentTotals: ["payment-totals"],
  paymentTotalsFor: (scope: PaymentScope, range: PaymentRange) => [
    "payment-totals",
    scope.environment,
    scope.agentId ?? "all",
    range.from,
    range.to,
    range.timeZone,
  ],
  setups: (agentId: string) => ["chain-setups", agentId],
  withdrawals: (agentId: string) => ["withdrawals", agentId],
  apiKeys: ["api-keys"],
};

export function useSession() {
  return useQuery({ queryKey: keys.session, queryFn: api.session });
}

export function useAgents() {
  return useQuery({ queryKey: keys.agents, queryFn: api.agents });
}

export type AgentList = { agents: Array<Agent>; loading: boolean; error?: string };

export function useAgentList(): AgentList {
  const agents = useAgents();
  if (agents.data === undefined) {
    return { agents: [], loading: true };
  }
  return agents.data.match({
    ok: (list) => ({ agents: list, loading: false }),
    err: (error) => ({ agents: [], loading: false, error: error.message }),
  });
}

export type AgentBalances = { agent: Agent; balances: Array<Balance>; loading: boolean };

export function useBalances(agents: Array<Agent>): Array<AgentBalances> {
  const environment = useEnvironment();
  const results = useQueries({
    queries: agents.map((agent) => ({
      queryKey: keys.balances(agent.id),
      queryFn: () => api.balances(agent.id),
      refetchInterval: 30_000,
    })),
  });
  return agents.map((agent, index) => {
    const data = results[index]?.data;
    const balances = data?.isOk()
      ? data.value.filter((balance) => inEnvironment(balance.chainId, environment))
      : [];
    return { agent, balances, loading: data === undefined };
  });
}

export type AgentPayment = Payment & { agent: Agent };

export function usePayments(agents: Array<Agent>): {
  payments: Array<AgentPayment>;
  loading: boolean;
  error?: string;
} {
  const environment = useEnvironment();
  const results = useQueries({
    queries: agents.map((agent) => ({
      queryKey: keys.payments(agent.id),
      queryFn: () => api.payments(agent.id),
      refetchInterval: 20_000,
    })),
  });
  const loading = results.some((result) => result.data === undefined);
  const failed = results.find((result) => result.data?.isErr());
  const payments = agents
    .flatMap((agent, index) => {
      const data = results[index]?.data;
      return data?.isOk() ? data.value.map((payment) => ({ ...payment, agent })) : [];
    })
    .filter((payment) => payment.chain !== null && payment.chain.environment === environment)
    .sort((a, b) => b.settledAt.localeCompare(a.settledAt));
  const error = failed?.data?.isErr() ? failed.data.error.message : undefined;
  return error === undefined ? { payments, loading } : { payments, loading, error };
}

export type PagedPayments = {
  payments: Array<AgentPayment>;
  nextCursor: string | null;
  loading: boolean;
  error?: string;
};

export function usePaymentsPage(
  agents: Array<Agent>,
  agentId: string | undefined,
  range: PaymentRange,
  cursor: string | undefined,
): PagedPayments {
  const scope: PaymentScope = { agentId, environment: useEnvironment() };
  const query = useQuery({
    queryKey: keys.paymentsPage(scope, range, cursor),
    queryFn: () => api.paymentsPage(scope, range, cursor),
    refetchInterval: cursor === undefined ? 20_000 : false,
    placeholderData: keepPreviousData,
  });
  if (query.data === undefined) {
    return { payments: [], nextCursor: null, loading: true };
  }
  return query.data.match({
    ok: (page) => ({
      payments: page.payments.flatMap(({ agentId: paidAgentId, ...payment }) => {
        const agent = agents.find((candidate) => candidate.id === paidAgentId);
        return agent === undefined ? [] : [{ ...payment, agent }];
      }),
      nextCursor: query.isPlaceholderData ? null : page.nextCursor,
      loading: false,
    }),
    err: (error) => ({ payments: [], nextCursor: null, loading: false, error: error.message }),
  });
}

export function usePaymentTotals(
  agentId: string | undefined,
  range: PaymentRange,
  enabled: boolean,
) {
  const scope: PaymentScope = { agentId, environment: useEnvironment() };
  const query = useQuery({
    queryKey: keys.paymentTotalsFor(scope, range),
    queryFn: () => api.paymentTotals(scope, range),
    refetchInterval: 20_000,
    placeholderData: keepPreviousData,
    enabled,
  });
  return {
    days: query.data?.isOk() ? query.data.value : [],
    loading: query.data === undefined,
    error: query.data?.isErr() ? query.data.error.message : undefined,
  };
}

export function ended(status: WithdrawalStatus): boolean {
  return status === "completed" || status === "failed" || status === "expired";
}

export function useWithdrawals(agentId: string | undefined) {
  const environment = useEnvironment();
  const query = useQuery({
    queryKey: keys.withdrawals(agentId ?? "none"),
    queryFn: () => api.withdrawals(agentId ?? ""),
    enabled: agentId !== undefined,
    refetchInterval: (state) => {
      const list = state.state.data?.isOk() ? state.state.data.value : [];
      return list.some((withdrawal) => !ended(withdrawal.status)) ? 3000 : 15_000;
    },
  });
  const list: Array<WithdrawalView> = query.data?.isOk()
    ? query.data.value.filter((withdrawal) =>
        inEnvironment(withdrawal.destination.chainId, environment),
      )
    : [];
  const finished = list.filter((withdrawal) => ended(withdrawal.status)).length;
  const queryClient = useQueryClient();
  const seen = useRef(finished);
  useEffect(() => {
    if (agentId !== undefined && finished !== seen.current) {
      seen.current = finished;
      void queryClient.invalidateQueries({ queryKey: keys.balances(agentId) });
    }
  }, [agentId, finished, queryClient]);
  return {
    withdrawals: list,
    loading: agentId !== undefined && query.data === undefined,
    error: query.data?.isErr() ? query.data.error.message : undefined,
  };
}

export function useChainSetups(agentId: string | undefined) {
  const environment = useEnvironment();
  const query = useQuery({
    queryKey: keys.setups(agentId ?? "none"),
    queryFn: () => api.chainSetups(agentId ?? ""),
    enabled: agentId !== undefined,
  });
  return query.data?.isOk()
    ? query.data.value.filter((setup) => inEnvironment(setup.chainId, environment))
    : [];
}

export function useApiKeys() {
  return useQuery({ queryKey: keys.apiKeys, queryFn: api.apiKeys });
}

export function useAllWithdrawals(agents: Array<Agent>) {
  const environment = useEnvironment();
  const results = useQueries({
    queries: agents.map((agent) => ({
      queryKey: keys.withdrawals(agent.id),
      queryFn: () => api.withdrawals(agent.id),
      refetchInterval: 15_000,
    })),
  });
  const withdrawals = results
    .flatMap((result) => (result.data?.isOk() ? result.data.value : []))
    .filter((withdrawal) => inEnvironment(withdrawal.destination.chainId, environment))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { withdrawals, loading: results.some((result) => result.data === undefined) };
}
