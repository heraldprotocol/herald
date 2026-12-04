import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  injectedWallet,
  metaMaskWallet,
  rabbyWallet,
  rainbowWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http } from "wagmi";
import { arbitrum, arbitrumSepolia, base, baseSepolia } from "wagmi/chains";

const projectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID ?? "";

const eoaWallets =
  projectId === ""
    ? [injectedWallet]
    : [metaMaskWallet, rabbyWallet, rainbowWallet, walletConnectWallet, injectedWallet];

export const wagmiConfig = createConfig({
  connectors: connectorsForWallets(
    [{ groupName: "Wallets with a private key", wallets: eoaWallets }],
    {
      appName: "Herald",
      projectId,
    },
  ),
  chains: [baseSepolia, arbitrumSepolia, base, arbitrum],
  transports: {
    [baseSepolia.id]: http(),
    [arbitrumSepolia.id]: http(),
    [base.id]: http(),
    [arbitrum.id]: http(),
  },
  ssr: true,
});
