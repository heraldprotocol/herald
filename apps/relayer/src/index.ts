import { enabledEnvironments } from "@hrld/core/environments";
import { Hono } from "hono";
import { sessionRoutes } from "./session/routes.ts";

const app = new Hono<{ Bindings: Env }>();

app.get("/health", (c) =>
  c.json({ status: "ok", environments: enabledEnvironments(c.env.MAINNET_ENABLED) }),
);

app.route("/session", sessionRoutes);

export default app;
