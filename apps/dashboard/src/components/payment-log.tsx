import { useQuery } from "@tanstack/react-query";
import { ReceiptIcon } from "lucide-react";
import { formatUnits } from "viem";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fetchPayments } from "@/lib/relayer";
import type { Agent, Payment } from "@/lib/relayer";

const refreshMs = 15_000;

const settledAt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function PaymentLog({ agent }: { agent: Agent }) {
  const payments = useQuery({
    queryKey: ["payments", agent.id],
    queryFn: () => fetchPayments(agent.id),
    refetchInterval: refreshMs,
  });

  return (
    <Card className="w-full max-w-3xl">
      <CardHeader>
        <CardTitle>
          Payments to <span className="font-mono">{agent.name}</span>
        </CardTitle>
        <CardDescription>
          Payments the Herald Facilitator settled, newest first. Payments settled by other
          facilitators still reach the Receiving Address but don’t show here.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {payments.data === undefined ? (
          <Spinner />
        ) : (
          payments.data.match({
            ok: (list) => <PaymentTable payments={list} />,
            err: (error) => (
              <Alert variant="destructive">
                <AlertTitle>Couldn’t load the payment log</AlertTitle>
                <AlertDescription>{error.message}</AlertDescription>
              </Alert>
            ),
          })
        )}
      </CardContent>
    </Card>
  );
}

function PaymentTable({ payments }: { payments: Array<Payment> }) {
  if (payments.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ReceiptIcon />
          </EmptyMedia>
          <EmptyTitle>No Payments yet</EmptyTitle>
          <EmptyDescription>
            Payments show here once a Buyer pays this Agent through the Herald Facilitator.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Settled</TableHead>
          <TableHead>Chain</TableHead>
          <TableHead>Buyer</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead>Transaction</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {payments.map((payment) => (
          <TableRow key={`${payment.chain?.chainId ?? "unknown"}:${payment.transactionHash}`}>
            <TableCell>{settledAt.format(new Date(payment.settledAt))}</TableCell>
            <TableCell>{payment.chain?.name ?? "Unknown chain"}</TableCell>
            <TableCell className="font-mono" title={payment.buyer}>
              {shorten(payment.buyer)}
            </TableCell>
            <TableCell className="text-right tabular-nums">{amount(payment)}</TableCell>
            <TableCell className="font-mono">
              {payment.chain ? (
                <a
                  className="underline underline-offset-4"
                  href={`${payment.chain.explorer}/tx/${payment.transactionHash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {shorten(payment.transactionHash)}
                </a>
              ) : (
                shorten(payment.transactionHash)
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function amount(payment: Payment): string {
  const { symbol, decimals, address } = payment.token;
  if (symbol === undefined || decimals === undefined) {
    return `${payment.amount} units of ${shorten(address)}`;
  }
  return `${formatUnits(BigInt(payment.amount), decimals)} ${symbol}`;
}

function shorten(hex: string): string {
  return `${hex.slice(0, 6)}…${hex.slice(-4)}`;
}
