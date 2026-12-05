import { useConnectModal } from "@rainbow-me/rainbowkit";
import { cn } from "cn";
import { useState } from "react";
import { isAddress, isAddressEqual } from "viem";
import { useAccount } from "wagmi";
import { Notice, Panel } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { WithdrawalSummary } from "@/components/withdraw/cheque";
import { useWithdrawalRun } from "@/components/withdraw/run";
import { StepList } from "@/components/withdraw/steps";
import { deadlineOf, hasSwap } from "@/components/withdraw/view";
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
  const started = Object.keys(run.states).length > 0;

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
      <WithdrawalSummary face={{ mode: "built", withdrawal, approved }} />

      {approved || !swap ? null : (
        <label className="flex cursor-pointer items-start gap-3 px-1 text-sm text-foreground">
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
            </a>
            .
          </span>
        </label>
      )}

      {approved ? null : (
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
      {approved || started ? null : (
        <p className="px-1 text-[13px] leading-relaxed text-pretty text-muted-foreground">
          Your wallet shows these fields as typed data from “Herald Operator”, and nothing can
          change once you sign.
        </p>
      )}
      {signerTried && !isSigner ? (
        <Notice
          tone="warning"
          title={`Connect your Owner wallet, ${shorten(signer ?? "")}, to approve`}
          action={
            address === undefined && openConnectModal ? (
              <Button variant="outline" onClick={openConnectModal}>
                Connect wallet
              </Button>
            ) : undefined
          }
        >
          {address === undefined
            ? "No wallet is connected."
            : `Connected as ${shorten(address)}. Switch to your Owner wallet and press Withdraw again.`}
        </Notice>
      ) : null}

      {expired ? (
        <Notice tone="danger" title="This Withdrawal expired">
          Press Edit and review it again.
        </Notice>
      ) : null}

      <Panel className="p-5">
        <StepList run={run} />
      </Panel>
    </div>
  );
}
