import { enabledEnvironments } from "@hrld/core/environments";
import { Hono } from "hono";

const app = new Hono<{ Bindings: Env }>();

app.get("/health", (c) =>
  c.json({ status: "ok", environments: enabledEnvironments(c.env.MAINNET_ENABLED) }),
);

export default app;
