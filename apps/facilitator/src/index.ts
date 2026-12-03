import { Hono } from "hono";

// `/supported`, `/verify`, `/settle` and `/health` arrive with the Facilitator ticket.
const app = new Hono<{ Bindings: Env }>();

export default app;
