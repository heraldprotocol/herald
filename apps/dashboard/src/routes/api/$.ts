import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

export const Route = createFileRoute("/api/$")({
  server: {
    handlers: {
      ANY: async ({ request }) => {
        const url = new URL(request.url);
        url.pathname = url.pathname.slice("/api".length);
        return env.RELAYER.fetch(new Request(url, request));
      },
    },
  },
});
