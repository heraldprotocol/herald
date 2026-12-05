import { useConnectModal } from "@rainbow-me/rainbowkit";
import { cn } from "cn";
import { useState } from "react";
import { isAddress, isAddressEqual } from "viem";
import { useAccount } from "wagmi";
import { Notice, Panel } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { Cheque } from "@/components/withdraw/cheque";
import { useWithdrawalRun } from "@/components/withdraw/run";
import { StepList } from "@/components/withdraw/steps";
import { setupHint, setupNeed } from "@/components/withdraw/draft";
import { chainsTouched, deadlineOf, hasSwap } from "@/components/withdraw/view";
import { fixtureMode } from "@/lib/flags";
import { shorten } from "@/lib/format";
import type { Agent, ChainSetup, WithdrawalView } from "@/lib/relayer";

const uniswapTerms = "https://uniswap.org/terms-of-service";

export function ReviewColumn({
  agent,
  withdrawal,
  setups,
  signer,
  approved,
  onEdit,
  onApproved,
}: {
  agent: Agent;
  withdrawal: WithdrawalView;
  setups: Array<ChainSetup>;
  signer: string | undefined;
  approved: boolean;
  onEdit: () => void;
  onApproved: (withdrawal: WithdrawalView) => void;
}) {
  const { address } = useAccount();
  const { openConnectModal } = useConnectModal();
  const run = useWithdrawalRun({ agentId: agent.id, withdrawal, setups, onApproved });
  const [terms, setTerms] = useState(false);
  const [signerTried, setSignerTried] = useState(false);
  const [expired, setExpired] = useState(false);
  const swap = hasSwap(withdrawal);
  const isSigner =
    fixtureMode ||
    (address !== undefined &&
      signer !== undefined &&
      isAddress(signer) &&
      isAddressEqual(address, signer));
  const approving = run.states.approve?.status === "running";
  const started = Object.keys(run.states).length > 0;
  const setup = setupHint(setupNeed(chainsTouched(withdrawal), setups));

  function press() {
    if (!isSigner) {
      setSignerTried(true);
      return;
    }
    if (deadlineOf(withdrawal).getTime() < Date.now()) {
      setExpired(true);
      return;
    }
    void run.start();
  }

  return (
    <div className="flex flex-col gap-5">
      <Cheque
        agent={agent}
        signer={signer}
        face={{ mode: "built", withdrawal, signing: approving, signed: approved }}
      />

      {approved || !swap ? null : (
        <div className="flex flex-col gap-4 px-1">
          {swap ? (
            <label className="flex cursor-pointer items-start gap-3 text-sm text-foreground">
              <Checkbox
                id="withdraw-terms"
                checked={terms}
                disabled={run.running}
                onCheckedChange={setTerms}
                className="mt-0.5"
              />
              <span>
                I accept the{" "}
                <a
                  className="font-medium text-link underline underline-offset-4 hover:no-underline"
                  href={uniswapTerms}
                  target="_blank"
                  rel="noreferrer"
                >
                  Uniswap Labs Terms of Service
                </a>{" "}
                for this route.
              </span>
            </label>
          ) : null}
        </div>
      )}

      {approved ? (
        <p role="status" className="px-1 text-sm text-muted-foreground">
          Approved. Herald is sending the Transfers now and pays the gas.
        </p>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            size="lg"
            className={cn(
              "h-11 gap-2 px-5 text-[15px] sm:flex-1",
              run.running && "disabled:opacity-100",
            )}
            aria-busy={run.running}
            disabled={run.running || expired || (swap && !terms)}
            onClick={press}
          >
            {run.running ? <Spinner data-icon="inline-start" /> : null}
            {run.running ? "Withdrawing…" : run.failed ? "Continue Withdrawal" : "Withdraw"}
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="h-11 px-5 text-[15px]"
            disabled={run.running}
            onClick={onEdit}
          >
            Edit
          </Button>
        </div>
      )}
      {swap && !terms && !approved ? (
        <p className="-mt-2 px-1 text-xs text-muted-foreground">
          Accept the Uniswap Labs terms to withdraw through this route.
        </p>
      ) : null}
      {approved || started || setup === undefined ? null : (
        <p className="-mt-2 px-1 text-[13px] leading-relaxed text-pretty text-muted-foreground">
          {setup}
        </p>
      )}
      {approved ? null : (
        <p className="px-1 text-[13px] leading-relaxed text-pretty text-muted-foreground">
          Your wallet shows the same fields as typed data from “Herald Operator”. Once you sign,
          nobody can change the amount, the chain, the recipient or the minimum price.
        </p>
      )}
      {signerTried && !isSigner ? (
        <Notice
          tone="warning"
          title={`Connect your Signer, ${shorten(signer ?? "")}, to approve`}
          action={
            address === undefined && openConnectModal ? (
              <Button variant="outline" onClick={openConnectModal}>
                Connect wallet
              </Button>
            ) : undefined
          }
        >
          {address === undefined
            ? "No wallet is connected. Only your Signer can approve a Withdrawal."
            : `Your wallet is connected as ${shorten(address)}. Switch to your Signer in your wallet, then press Withdraw again.`}
        </Notice>
      ) : null}

      {expired ? (
        <Notice tone="danger" title="This Withdrawal expired">
          It wasn’t approved in time, so the quote no longer holds. Press Edit and review it again.
        </Notice>
      ) : null}

      <Panel className="flex flex-col gap-4 p-5">
        <h3 className="text-sm font-semibold text-ink">
          {started ? "Progress" : "What happens when you press Withdraw"}
        </h3>
        <StepList run={run} />
      </Panel>
    </div>
  );
}
