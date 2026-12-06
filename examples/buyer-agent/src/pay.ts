import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

const envFile = new URL("../.env", import.meta.url);
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const url = process.argv[2] ?? process.env.PAID_API_URL;
const wallet = process.env.OWS_WALLET;

if (!url || !wallet) {
  console.error(
    "Usage: OWS_WALLET=<wallet name> vp run pay <url>, for example http://localhost:4021/weather. See examples/buyer-agent/README.md.",
  );
  process.exit(2);
}

const ows = spawn("ows", ["pay", "request", url, "--wallet", wallet], { stdio: "inherit" });

ows.on("error", (error) => {
  console.error(
    `Couldn't start ows (${error.message}). Install OpenWallet with npm i -g @open-wallet-standard/core.`,
  );
  process.exit(1);
});

ows.on("exit", (code) => {
  process.exit(code ?? 1);
});
