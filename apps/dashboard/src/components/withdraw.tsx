import { findChain } from "@hrld/core/environments";
import { withdrawalTypedData } from "@hrld/core/withdrawals";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Result, TaggedError } from "better-result";
import { ArrowUpRightIcon } from "lucide-react";
import { useState } from "react";
import { formatUnits, getAddress, isAddress, isAddressEqual, zeroAddress } from "viem";
import { useAccount, useSignTypedData } from "wagmi";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  approveWithdrawal,
  buildWithdrawal,
  fetchBalances,
  fetchChainSetups,
  fetchWithdrawals,
} from "@/lib/relayer";
import type { Agent, TransferStatus, WithdrawalStatus, WithdrawalView } from "@/lib/relayer";

const activeRefreshMs = 3000;

const idleRefreshMs = 15_000;

const uniswapTerms = "https://uniswap.org/terms-of-service";

type TokenChoice = "stablecoin" | "native" | "other";

const shown = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const transferLabels: Record<TransferStatus, string> = {
  pending: "Pending",
  submitted: "Submitted",
  delivered: "Delivered",
  failed: "Failed",
};

class NotTheSignerError extends TaggedError("NotTheSignerError")<{
  signer: string;
  message: string;
}> {
  constructor(args: { signer: string }) {
    super({ ...args, message: `Connect your Signer, ${args.signer}, to approve the Withdrawal.` });
  }
}

class ApprovalDeclinedError extends TaggedError("ApprovalDeclinedError")<{
  cause: unknown;
  message: string;
}> {
  constructor(args: { cause: unknown }) {
    super({ ...args, message: "The wallet didn’t sign the Approval. Nothing moved. Try again." });
  }
}

export function Withdraw({ agent, signer }: { agent: Agent; signer: string }) {
  const withdrawalsKey = ["withdrawals", agent.id];
  const withdrawals = useQuery({
    queryKey: withdrawalsKey,
    queryFn: () => fetchWithdrawals(agent.id),
    refetchInterval: (query) => {
      const list = query.state.data?.isOk() ? query.state.data.value : [];
      return list.some((withdrawal) => !ended(withdrawal.status)) ? activeRefreshMs : idleRefreshMs;
    },
  });

  return (
    <Card className="w-full max-w-3xl">
      <CardHeader>
        <CardTitle>
          Withdraw from <span className="font-mono">{agent.name}</span>
        </CardTitle>
        <CardDescription>
          Move the Agent’s balance on one chain to any address on that chain, as the stablecoin or
          swapped through Uniswap. Your Signer approves it with one signature, whichever chain your
          wallet is on. Herald pays the gas.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <WithdrawForm agent={agent} signer={signer} withdrawalsKey={withdrawalsKey} />
        {withdrawals.data === undefined ? (
          <Spinner />
        ) : (
          withdrawals.data.match({
            ok: (list) => <WithdrawalTable withdrawals={list} />,
            err: (error) => (
              <Alert variant="destructive">
                <AlertTitle>Couldn’t load the Withdrawals</AlertTitle>
                <AlertDescription>{error.message}</AlertDescription>
              </Alert>
            ),
          })
        )}
      </CardContent>
    </Card>
  );
}

function WithdrawForm({
  agent,
  signer,
  withdrawalsKey,
}: {
  agent: Agent;
  signer: string;
  withdrawalsKey: Array<string>;
}) {
  const queryClient = useQueryClient();
  const { address } = useAccount();
  const { signTypedDataAsync } = useSignTypedData();
  const balances = useQuery({
    queryKey: ["balances", agent.id],
    queryFn: () => fetchBalances(agent.id),
  });
  const setups = useQuery({
    queryKey: ["chain-setups", agent.id],
    queryFn: () => fetchChainSetups(agent.id),
  });
  const [chainId, setChainId] = useState<number>();
  const [recipient, setRecipient] = useState("");
  const [tokenChoice, setTokenChoice] = useState<TokenChoice>("stablecoin");
  const [otherToken, setOtherToken] = useState("");
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState<string>();
  const [review, setReview] = useState<WithdrawalView>();

  const balanceList = balances.data?.isOk() ? balances.data.value : [];
  const setupList = setups.data?.isOk() ? setups.data.value : [];
  const usable = balanceList.filter(
    (balance) =>
      balance.amount !== null &&
      balance.amount > 0n &&
      setupList.some((setup) => setup.chainId === balance.chainId && setup.status === "set_up"),
  );
  const chosen = usable.find((balance) => balance.chainId === chainId) ?? usable[0];
  const recipientValue = recipient === "" ? (address ?? "") : recipient;
  const recipientValid = isAddress(recipientValue);
  const chain = chosen ? findChain({ chainId: chosen.chainId })?.chain : undefined;
  const swappable = chain?.universalRouter !== undefined;
  const choice = swappable ? tokenChoice : "stablecoin";
  const otherTokenValid = isAddress(otherToken);
  const token =
    choice === "stablecoin"
      ? chosen?.token.address
      : choice === "native"
        ? zeroAddress
        : otherTokenValid
          ? getAddress(otherToken)
          : undefined;

  async function handleReview() {
    if (!chosen || !recipientValid || token === undefined) {
      return;
    }
    setPending(choice === "stablecoin" ? "Building" : "Getting a Uniswap quote");
    setError(undefined);
    const built = await buildWithdrawal(agent.id, {
      chainId: chosen.chainId,
      token,
      recipient: getAddress(recipientValue),
    });
    setPending(undefined);
    built.match({ ok: setReview, err: (failure) => setError(failure.message) });
    void queryClient.invalidateQueries({ queryKey: withdrawalsKey });
  }

  async function handleApprove(withdrawal: WithdrawalView) {
    setError(undefined);
    const outcome = await Result.gen(async function* () {
      if (!address || !isAddressEqual(address, getAddress(signer))) {
        return Result.err(new NotTheSignerError({ signer }));
      }
      setPending("Sign the Approval in your wallet");
      const signature = yield* Result.await(
        Result.tryPromise({
          try: () =>
            signTypedDataAsync(withdrawalTypedData(withdrawal.message, withdrawal.operator)),
          catch: (cause) => new ApprovalDeclinedError({ cause }),
        }),
      );
      setPending("Submitting");
      return approveWithdrawal(agent.id, withdrawal.id, signature);
    });
    setPending(undefined);
    outcome.match({
      ok: () => setReview(undefined),
      err: (failure) => setError(failure.message),
    });
    void queryClient.invalidateQueries({ queryKey: withdrawalsKey });
    void queryClient.invalidateQueries({ queryKey: ["balances", agent.id] });
  }

  if (review) {
    return (
      <Review
        withdrawal={review}
        pending={pending}
        error={error}
        onApprove={() => void handleApprove(review)}
        onCancel={() => {
          setReview(undefined);
          setError(undefined);
        }}
      />
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void handleReview();
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`withdraw-chain-${agent.id}`}>Chain</FieldLabel>
          <NativeSelect
            id={`withdraw-chain-${agent.id}`}
            className="w-full"
            value={chosen?.chainId ?? ""}
            disabled={usable.length === 0}
            onChange={(event) => setChainId(Number(event.target.value))}
          >
            {balanceList.map((balance) => (
              <NativeSelectOption
                key={balance.chainId}
                value={balance.chainId}
                disabled={!usable.includes(balance)}
              >
                {balance.name}: {formatBalance(balance.amount, balance.token)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>
            {usable.length === 0
              ? "No chain has a balance and a set-up Receiving Address yet. Set the Agent up on a chain that holds funds."
              : "The whole balance on this chain is withdrawn. Payments that arrive later stay with the Agent."}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`withdraw-token-${agent.id}`}>Token</FieldLabel>
          <NativeSelect
            id={`withdraw-token-${agent.id}`}
            className="w-full"
            disabled={!chosen}
            value={choice}
            onChange={(event) => setTokenChoice(tokenChoiceOf(event.target.value))}
          >
            {chosen ? (
              <NativeSelectOption value="stablecoin">{chosen.token.symbol}</NativeSelectOption>
            ) : null}
            {chain && swappable ? (
              <>
                <NativeSelectOption value="native">
                  {chain.native.symbol}, swapped through Uniswap
                </NativeSelectOption>
                <NativeSelectOption value="other">
                  Another token, swapped through Uniswap
                </NativeSelectOption>
              </>
            ) : null}
          </NativeSelect>
          <FieldDescription>
            {swappable
              ? "A swap is quoted by the Uniswap Trading API. You see the expected output before you sign."
              : `Swaps aren’t available on ${chosen?.name ?? "this chain"}.`}
          </FieldDescription>
        </Field>
        {choice === "other" ? (
          <Field data-invalid={(otherToken !== "" && !otherTokenValid) || undefined}>
            <FieldLabel htmlFor={`withdraw-other-token-${agent.id}`}>Token address</FieldLabel>
            <Input
              id={`withdraw-other-token-${agent.id}`}
              className="font-mono"
              value={otherToken}
              placeholder="0x…"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={(otherToken !== "" && !otherTokenValid) || undefined}
              onChange={(event) => setOtherToken(event.target.value)}
            />
            {otherToken !== "" && !otherTokenValid ? (
              <FieldError>That isn’t an EVM address.</FieldError>
            ) : (
              <FieldDescription>
                Any ERC-20 on {chosen?.name ?? "the chain"} that Uniswap can route to.
              </FieldDescription>
            )}
          </Field>
        ) : null}
        <Field data-invalid={(recipientValue !== "" && !recipientValid) || undefined}>
          <FieldLabel htmlFor={`withdraw-recipient-${agent.id}`}>Recipient</FieldLabel>
          <Input
            id={`withdraw-recipient-${agent.id}`}
            className="font-mono"
            value={recipientValue}
            placeholder="0x…"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setRecipient(event.target.value)}
          />
          {recipientValue !== "" && !recipientValid ? (
            <FieldError>That isn’t an EVM address.</FieldError>
          ) : (
            <FieldDescription>Any address on {chosen?.name ?? "the chain"}.</FieldDescription>
          )}
        </Field>
      </FieldGroup>
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Couldn’t build the Withdrawal</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        type="submit"
        className="self-start"
        disabled={!chosen || !recipientValid || token === undefined || pending !== undefined}
      >
        {pending ? <Spinner data-icon="inline-start" /> : null}
        {pending ?? "Review Withdrawal"}
      </Button>
    </form>
  );
}

function Review({
  withdrawal,
  pending,
  error,
  onApprove,
  onCancel,
}: {
  withdrawal: WithdrawalView;
  pending: string | undefined;
  error: string | undefined;
  onApprove: () => void;
  onCancel: () => void;
}) {
  const deadline = new Date(Number(withdrawal.message.deadline) * 1000);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const swaps = withdrawal.transfers.some((transfer) => transfer.kind === "SWAP");
  const destination = withdrawal.destination.token;
  return (
    <div className="flex flex-col gap-4">
      <Table>
        <TableBody>
          {withdrawal.transfers.map((transfer) => (
            <TransferReview
              key={transfer.index}
              transfer={transfer}
              minPrice={withdrawal.message.transfers[transfer.index]?.minPrice ?? 0n}
              destination={destination}
            />
          ))}
          <TableRow>
            <TableCell>To</TableCell>
            <TableCell className="text-right font-mono break-all">
              {withdrawal.message.recipient}
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell>From</TableCell>
            <TableCell className="text-right font-mono break-all">
              {withdrawal.message.account}
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell>Approve before</TableCell>
            <TableCell className="text-right">{shown.format(deadline)}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <p className="text-sm text-muted-foreground">
        Your wallet shows the same fields as typed data from “Herald Operator”. Once you sign,
        nobody can change the amount, the chain, the recipient or the minimum price.
        {swaps
          ? " If the swap would pay less than the minimum price, the Operator contract refuses it and the funds stay with the Agent."
          : ""}
      </p>
      {swaps ? (
        <Field orientation="horizontal">
          <Checkbox
            id={`uniswap-terms-${withdrawal.id}`}
            checked={termsAccepted}
            onCheckedChange={setTermsAccepted}
          />
          <FieldLabel htmlFor={`uniswap-terms-${withdrawal.id}`} className="font-normal">
            <span>
              I accept the{" "}
              <a
                className="underline underline-offset-4"
                href={uniswapTerms}
                target="_blank"
                rel="noreferrer"
              >
                Uniswap Labs Terms of Service
              </a>{" "}
              for this route.
            </span>
          </FieldLabel>
        </Field>
      ) : null}
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Couldn’t approve the Withdrawal</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex gap-2">
        <Button disabled={pending !== undefined || (swaps && !termsAccepted)} onClick={onApprove}>
          {pending ? <Spinner data-icon="inline-start" /> : null}
          {pending ?? "Approve"}
        </Button>
        <Button variant="outline" disabled={pending !== undefined} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function TransferReview({
  transfer,
  minPrice,
  destination,
}: {
  transfer: WithdrawalView["transfers"][number];
  minPrice: bigint;
  destination: WithdrawalView["destination"]["token"];
}) {
  const chainName = transfer.chainName ?? `chain ${transfer.chainId}`;
  if (transfer.kind !== "SWAP") {
    return (
      <TableRow>
        <TableCell>Send at most</TableCell>
        <TableCell className="text-right tabular-nums">
          {formatAmount(transfer.maxAmount, transfer.token)} on {chainName}
        </TableCell>
      </TableRow>
    );
  }
  return (
    <>
      <TableRow>
        <TableCell>Swap at most</TableCell>
        <TableCell className="text-right tabular-nums">
          {formatAmount(transfer.maxAmount, transfer.token)} on {chainName}
        </TableCell>
      </TableRow>
      {transfer.quotedOutput ? (
        <TableRow>
          <TableCell>Expected</TableCell>
          <TableCell className="text-right tabular-nums">
            ≈ {formatAmount(transfer.quotedOutput, destination)} after fees
          </TableCell>
        </TableRow>
      ) : null}
      {transfer.minimumOutput ? (
        <TableRow>
          <TableCell>Receive at least</TableCell>
          <TableCell className="text-right tabular-nums">
            {formatAmount(transfer.minimumOutput, destination)}
          </TableCell>
        </TableRow>
      ) : null}
      <TableRow>
        <TableCell>Minimum price</TableCell>
        <TableCell className="text-right tabular-nums">
          {formatAmount(minPrice.toString(), destination)} per{" "}
          {transfer.token.symbol ?? "input token"}
        </TableCell>
      </TableRow>
      <TableRow>
        <TableCell>Route</TableCell>
        <TableCell className="text-right">Powered by Uniswap Labs</TableCell>
      </TableRow>
    </>
  );
}

function WithdrawalTable({ withdrawals }: { withdrawals: Array<WithdrawalView> }) {
  if (withdrawals.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ArrowUpRightIcon />
          </EmptyMedia>
          <EmptyTitle>No Withdrawals yet</EmptyTitle>
          <EmptyDescription>Withdrawals show here with each Transfer’s status.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Built</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Transfers</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {withdrawals.map((withdrawal) => (
          <TableRow key={withdrawal.id}>
            <TableCell className="align-top">
              {shown.format(new Date(withdrawal.createdAt))}
            </TableCell>
            <TableCell className="align-top">
              <Badge variant={withdrawal.status === "failed" ? "destructive" : "outline"}>
                {withdrawalLabel(withdrawal)}
              </Badge>
            </TableCell>
            <TableCell className="flex flex-col gap-1">
              {withdrawal.transfers.map((transfer) => (
                <span key={transfer.index} className="flex flex-wrap items-center gap-2">
                  <Badge variant={transfer.status === "delivered" ? "secondary" : "outline"}>
                    {transferLabels[transfer.status]}
                  </Badge>
                  <span className="tabular-nums">
                    {formatAmount(transfer.amount ?? transfer.maxAmount, transfer.token)}
                    {transfer.kind === "SWAP" && transfer.quotedOutput
                      ? ` → ≈ ${formatAmount(transfer.quotedOutput, withdrawal.destination.token)}`
                      : ""}{" "}
                    on {transfer.chainName ?? `chain ${transfer.chainId}`}
                  </span>
                  {transfer.transactionHash && transfer.explorer ? (
                    <a
                      className="font-mono underline underline-offset-4"
                      href={`${transfer.explorer}/tx/${transfer.transactionHash}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {shorten(transfer.transactionHash)}
                    </a>
                  ) : null}
                  {transfer.status === "failed" && transfer.error ? (
                    <span className="text-muted-foreground">
                      {transfer.error}
                      {withdrawal.status === "processing" ? " Retrying." : ""}
                    </span>
                  ) : null}
                </span>
              ))}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function tokenChoiceOf(value: string): TokenChoice {
  return value === "native" || value === "other" ? value : "stablecoin";
}

function ended(status: WithdrawalStatus): boolean {
  return status === "completed" || status === "failed" || status === "expired";
}

function withdrawalLabel(withdrawal: WithdrawalView): string {
  switch (withdrawal.status) {
    case "awaiting_approval":
      return "Awaiting approval";
    case "processing":
      return `Processing (${withdrawal.transfersEnded}/${withdrawal.transfers.length})`;
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
    case "expired":
      return "Expired";
  }
}

function formatBalance(amount: bigint | null, token: { symbol: string; decimals: number }): string {
  return amount === null ? "unavailable" : `${formatUnits(amount, token.decimals)} ${token.symbol}`;
}

function formatAmount(
  amount: string,
  token: { address: string; symbol?: string; decimals?: number },
): string {
  if (token.symbol === undefined || token.decimals === undefined) {
    return `${amount} units of ${shorten(token.address)}`;
  }
  return `${formatUnits(BigInt(amount), token.decimals)} ${token.symbol}`;
}

function shorten(hex: string): string {
  return `${hex.slice(0, 6)}…${hex.slice(-4)}`;
}
