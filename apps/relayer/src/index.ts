import { enabledEnvironments } from "@hrld/core/environments";
import { Hono } from "hono";
import { agentRoutes } from "./agents/routes.ts";
import { apiKeyRoutes } from "./api-keys/routes.ts";
import { ensRoutes } from "./ens/routes.ts";
import { nameRoutes } from "./names/routes.ts";
import { paymentRoutes } from "./payments/routes.ts";
import { sessionRoutes } from "./session/routes.ts";

export { RelayerChain } from "./chains/relayer-chain.ts";
export { WithdrawalRun } from "./withdrawals/withdrawal-run.ts";

const app = new Hono<{ Bindings: Env }>();

app.get("/health", (c) =>
  c.json({ status: "ok", environments: enabledEnvironments(c.env.MAINNET_ENABLED) }),
);

app.route("/session", sessionRoutes);

app.route("/agents", agentRoutes);

app.route("/api-keys", apiKeyRoutes);

app.route("/payments", paymentRoutes);

app.route("/ens", ensRoutes);

app.route("/names", nameRoutes);

export default app;
