import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  injectedWallet,
  metaMaskWallet,
  rabbyWallet,
  rainbowWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http } from "wagmi";
import {
  arbitrum,
  arbitrumSepolia,
  arc,
  arcTestnet,
  base,
  baseSepolia,
  monad,
  robinhood,
} from "wagmi/chains";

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
  chains: [baseSepolia, arbitrumSepolia, arcTestnet, base, arbitrum, arc, robinhood, monad],
  transports: {
    [baseSepolia.id]: http(),
    [arbitrumSepolia.id]: http(),
    [arcTestnet.id]: http(),
    [base.id]: http(),
    [arbitrum.id]: http(),
    [arc.id]: http(),
    [robinhood.id]: http(),
    [monad.id]: http(),
  },
  ssr: true,
});
