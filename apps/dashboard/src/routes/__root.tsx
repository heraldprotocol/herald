import rainbowKitCss from "@rainbow-me/rainbowkit/styles.css?url";
import type { QueryClient } from "@tanstack/react-query";
import { HeadContent, Outlet, Scripts, createRootRouteWithContext } from "@tanstack/react-router";
import favicon from "@/assets/brand/logo.svg?url";
import { Providers } from "@/components/providers";
import { fetchDeployment } from "@/lib/deployment";
import { setFixtureEnvironment } from "@/lib/fixtures";
import appCss from "@/styles.css?url";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: async () => {
    const deployment = await fetchDeployment();
    setFixtureEnvironment(deployment.environment);
    return deployment;
  },
  staleTime: Number.POSITIVE_INFINITY,
  head: () => ({
    meta: [
      { charSet: "utf8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "Herald" },
      { name: "color-scheme", content: "light dark" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: favicon },
      { rel: "stylesheet", href: rainbowKitCss },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  component: RootDocument,
});

function RootDocument() {
  const { queryClient } = Route.useRouteContext();
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="min-h-svh">
        <Providers queryClient={queryClient}>
          <Outlet />
        </Providers>
        <Scripts />
      </body>
    </html>
  );
}
