import { RainbowKitProvider, darkTheme, lightTheme } from "@rainbow-me/rainbowkit";
import { QueryClientProvider } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { ThemeProvider, useTheme } from "next-themes";
import type { ReactNode } from "react";
import { WagmiProvider } from "wagmi";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { wagmiConfig } from "@/lib/wallet";

const walletTheme = {
  accentColor: "#006AFF",
  accentColorForeground: "#ffffff",
  borderRadius: "medium" as const,
  fontStack: "system" as const,
};

function Wallets({ children }: { children: ReactNode }) {
  const { resolvedTheme } = useTheme();
  return (
    <RainbowKitProvider
      theme={resolvedTheme === "dark" ? darkTheme(walletTheme) : lightTheme(walletTheme)}
      appInfo={{ appName: "Herald" }}
    >
      {children}
    </RainbowKitProvider>
  );
}

export function Providers({
  queryClient,
  children,
}: {
  queryClient: QueryClient;
  children: ReactNode;
}) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <WagmiProvider config={wagmiConfig}>
        <QueryClientProvider client={queryClient}>
          <Wallets>
            <TooltipProvider delay={250}>
              {children}
              <Toaster position="bottom-right" />
            </TooltipProvider>
          </Wallets>
        </QueryClientProvider>
      </WagmiProvider>
    </ThemeProvider>
  );
}
