import type { Chain } from "@hrld/core/environments";
import { cn } from "cn";
import { ClipboardPasteIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ChainIcon, TokenIcon } from "@/components/brand/marks";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { swappable } from "@/components/withdraw/draft";
import type { Recipient, TokenChoice } from "@/components/withdraw/draft";
import { GroupTitle } from "@/components/withdraw/from";
import type { PastedToken } from "@/components/withdraw/pasted-token";
import { listedTokens } from "@/lib/marks";
import type { TokenMark } from "@/lib/marks";

const choices: Array<TokenChoice> = ["stable", "native", "pasted"];

function choiceOf(value: unknown): TokenChoice {
  return choices.find((choice) => choice === value) ?? "stable";
}

const disabledTrigger =
  "disabled:opacity-100 disabled:text-muted-foreground disabled:[&_[data-slot=select-value]]:text-muted-foreground";

const disabledItem = "data-disabled:opacity-100 data-disabled:text-muted-foreground";

export function ToGroup({
  chains,
  destination,
  onDestination,
  token,
  onToken,
  pasted,
  onPasted,
  pastedToken,
  recipient,
  onRecipient,
  locked,
}: {
  chains: ReadonlyArray<Chain>;
  destination: Chain | undefined;
  onDestination: (chainId: number) => void;
  token: TokenChoice;
  onToken: (choice: TokenChoice) => void;
  pasted: string;
  onPasted: (text: string) => void;
  pastedToken: PastedToken;
  recipient: Recipient;
  onRecipient: (text: string) => void;
  locked: boolean;
}) {
  const chainItems = chains.map((chain) => ({
    value: String(chain.chainId),
    label: chain.name,
  }));
  const canSwap = destination ? swappable(destination) : false;
  const listed = destination ? listedTokens(destination) : [];
  const tokenItems = [
    ...listed.map((mark, index) => ({
      value: index === 0 ? "stable" : "native",
      label: `${mark.name} · ${mark.symbol}`,
      mark,
      disabled: index > 0 && !canSwap,
    })),
    { value: "pasted", label: "Paste a token address", mark: undefined, disabled: !canSwap },
  ];
  const chosen = tokenItems.find((item) => item.value === token);

  return (
    <fieldset aria-labelledby="withdraw-to" className="flex min-w-0 flex-col gap-5">
      <GroupTitle id="withdraw-to">To</GroupTitle>

      <Field label="Chain" htmlFor="withdraw-destination">
        <Select
          items={chainItems}
          value={destination ? String(destination.chainId) : null}
          onValueChange={(value) => onDestination(Number(value))}
          disabled={locked || chains.length === 0}
        >
          <SelectTrigger
            id="withdraw-destination"
            className={cn("h-10 w-full bg-card sm:w-80", disabledTrigger)}
          >
            <SelectValue placeholder="Pick a chain">
              {() =>
                destination ? (
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <ChainIcon chain={destination} className="size-4 rounded-sm" />
                    <span className="truncate">{destination.name}</span>
                  </span>
                ) : (
                  <span className="text-muted-foreground">Pick a chain</span>
                )
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {chains.map((chain) => (
              <SelectItem key={chain.chainId} value={String(chain.chainId)} className="py-1.5">
                <ChainIcon chain={chain} className="size-4 rounded-sm" />
                {chain.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field label="Token" htmlFor="withdraw-token">
        <Select
          items={tokenItems}
          value={token}
          onValueChange={(value) => onToken(choiceOf(value))}
          disabled={locked || destination === undefined}
        >
          <SelectTrigger
            id="withdraw-token"
            className={cn("h-10 w-full bg-card sm:w-80", disabledTrigger)}
          >
            <SelectValue>
              {() =>
                chosen ? (
                  <span className="flex items-center gap-2">
                    {chosen.mark ? (
                      <TokenIcon token={chosen.mark} className="size-4" />
                    ) : (
                      <ClipboardPasteIcon className="size-4 text-muted-foreground" />
                    )}
                    {chosen.label}
                  </span>
                ) : null
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {tokenItems.map((item) => (
              <SelectItem
                key={item.value}
                value={item.value}
                disabled={item.disabled}
                className={cn("py-1.5", disabledItem)}
              >
                {item.mark ? (
                  <TokenIcon token={item.mark} className="size-4" />
                ) : (
                  <ClipboardPasteIcon className="size-4 text-muted-foreground" />
                )}
                <span className="flex flex-col gap-0.5">
                  {item.label}
                  {item.disabled && destination ? (
                    <span className="text-xs text-muted-foreground">
                      No swaps on {destination.name}
                    </span>
                  ) : null}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {token === "pasted" && destination ? (
        <PastedField
          chain={destination}
          text={pasted}
          onText={onPasted}
          token={pastedToken}
          locked={locked}
        />
      ) : null}

      <Field label="Recipient" htmlFor="withdraw-recipient" error={recipient.error}>
        <Input
          id="withdraw-recipient"
          value={recipient.text}
          onChange={(event) => onRecipient(event.target.value)}
          readOnly={locked}
          placeholder="0x…"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={recipient.error ? true : undefined}
          aria-describedby={recipient.error ? "withdraw-recipient-hint" : undefined}
          className={cn(
            "micr h-10 bg-card text-[11px] tracking-normal sm:text-[13px] sm:tracking-[0.06em]",
            locked && "bg-muted/60 text-muted-foreground",
          )}
        />
      </Field>
    </fieldset>
  );
}

function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={htmlFor} className="w-fit text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-hint`} className="text-[13px] text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function PastedField({
  chain,
  text,
  onText,
  token,
  locked,
}: {
  chain: Chain;
  text: string;
  onText: (text: string) => void;
  token: PastedToken;
  locked: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="withdraw-pasted" className="w-fit text-sm font-medium text-ink">
        Token address on {chain.name}
      </label>
      <Input
        id="withdraw-pasted"
        value={text}
        onChange={(event) => onText(event.target.value)}
        readOnly={locked}
        placeholder="0x…"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={token.state === "invalid" || token.state === "missing" ? true : undefined}
        aria-describedby="withdraw-pasted-status"
        className="micr h-10 text-[13px] tracking-[0.06em]"
      />
      <div id="withdraw-pasted-status" aria-live="polite" className="text-[13px]">
        <PastedStatus chain={chain} token={token} />
      </div>
    </div>
  );
}

function PastedStatus({ chain, token }: { chain: Chain; token: PastedToken }) {
  if (token.state === "empty") {
    return <p className="text-muted-foreground">Any ERC-20 that Uniswap can route to.</p>;
  }
  if (token.state === "invalid") {
    return (
      <p className="text-destructive">That isn’t a token address. It’s 0x and 40 hex characters.</p>
    );
  }
  if (token.state === "loading") {
    return (
      <p className="inline-flex items-center gap-2 text-muted-foreground">
        <Spinner className="size-3.5" />
        Reading the token…
      </p>
    );
  }
  if (token.state === "missing") {
    return <p className="text-destructive">No ERC-20 token at this address on {chain.name}.</p>;
  }
  return <PastedFace token={token.token} />;
}

function PastedFace({ token }: { token: TokenMark }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="inline-flex items-center gap-2 text-sm text-ink">
        <TokenIcon token={token} className="size-5" />
        <span>
          <span className="font-medium">{token.name}</span>
          <span className="text-muted-foreground">
            {" "}
            · {token.symbol} · {token.decimals} decimals
          </span>
        </span>
      </span>
      {token.listed ? null : (
        <span className="inline-flex items-center gap-1.5 font-medium text-warning">
          <TriangleAlertIcon className="size-3.5" />
          Unverified token. Check the address.
        </span>
      )}
    </div>
  );
}
