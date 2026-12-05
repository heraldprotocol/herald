import { createServerFn } from "@tanstack/react-start";

export type { Deployment } from "@/lib/deployment.server";

export const fetchDeployment = createServerFn({ method: "GET" }).handler(async () => {
  const { readDeployment } = await import("@/lib/deployment.server");
  return readDeployment();
});

export const fetchSignedIn = createServerFn({ method: "GET" }).handler(async () => {
  const { readSignedIn } = await import("@/lib/deployment.server");
  return readSignedIn();
});
