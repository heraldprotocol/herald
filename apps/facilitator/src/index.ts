import { enabledEnvironments } from "@hrld/core/environments";
import { Hono } from "hono";
import { paymentRoutes } from "./routes.ts";

export { GasKey } from "./gas-key.ts";
export { UnrecordedPayments } from "./unrecorded-payments.ts";

const app = new Hono<{ Bindings: Env }>();

app.get("/health", (c) =>
  c.json({ status: "ok", environments: enabledEnvironments(c.env.MAINNET_ENABLED) }),
);

app.route("/", paymentRoutes);

export default app;
