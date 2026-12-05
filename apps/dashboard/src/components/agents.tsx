import { Turnstile } from "@marsidev/react-turnstile";
import type { TurnstileInstance } from "@marsidev/react-turnstile";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BotIcon, CheckIcon, CopyIcon } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { PaymentLog } from "@/components/payment-log";
import { Withdraw } from "@/components/withdraw";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { Spinner } from "@/components/ui/spinner";
import { ReceivingAddressSetup } from "@/components/receiving-address-setup";
import { checkAgentName, createAgent, fetchAgents } from "@/lib/relayer";
import type { Agent } from "@/lib/relayer";

const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

const nameCheckDelayMs = 300;

export function Agents({ providerId, signer }: { providerId: string; signer: string }) {
  const agentsKey = ["agents", providerId];
  const agents = useQuery({ queryKey: agentsKey, queryFn: fetchAgents });

  const list = agents.data?.isOk() ? agents.data.value : [];

  return (
    <>
      <Card className="w-full max-w-xl">
        <CardHeader>
          <CardTitle>Agents</CardTitle>
          <CardDescription>
            Each Agent has an Agent name and one Receiving Address, the same on every chain. It
            receives Payments everywhere from the start. Before you move funds out on a chain, set
            it up there: Herald deploys it and pays the gas, and your Signer signs 3 messages.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          {agents.data === undefined ? (
            <Spinner />
          ) : (
            agents.data.match({
              ok: (list) => <AgentList agents={list} />,
              err: (error) => (
                <Alert variant="destructive">
                  <AlertTitle>Couldn’t load your Agents</AlertTitle>
                  <AlertDescription>{error.message}</AlertDescription>
                </Alert>
              ),
            })
          )}
          <CreateAgent agentsKey={agentsKey} />
        </CardContent>
      </Card>
      {list.map((agent) => (
        <Fragment key={agent.id}>
          <Withdraw agent={agent} signer={signer} />
          <PaymentLog agent={agent} />
        </Fragment>
      ))}
    </>
  );
}

function AgentList({ agents }: { agents: Array<Agent> }) {
  if (agents.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <BotIcon />
          </EmptyMedia>
          <EmptyTitle>No Agents yet</EmptyTitle>
          <EmptyDescription>Create your first Agent below. It’s free.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <ItemGroup>
      {agents.map((agent) => (
        <Item key={agent.id} variant="outline">
          <ItemContent className="min-w-0">
            <ItemTitle className="font-mono">{agent.name}</ItemTitle>
            <ItemDescription className="font-mono break-all">
              {agent.receivingAddress}
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <CopyButton value={agent.receivingAddress} label={`Copy ${agent.name}’s address`} />
          </ItemActions>
          <ItemFooter className="flex-col items-stretch">
            <ReceivingAddressSetup agentId={agent.id} />
          </ItemFooter>
        </Item>
      ))}
    </ItemGroup>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
  }

  return (
    <Button variant="ghost" size="icon-sm" aria-label={label} onClick={() => void copy()}>
      {copied ? <CheckIcon /> : <CopyIcon />}
    </Button>
  );
}

function useSettled(value: string, delayMs: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}

function CreateAgent({ agentsKey }: { agentsKey: Array<string> }) {
  const queryClient = useQueryClient();
  const turnstile = useRef<TurnstileInstance>(null);
  const [label, setLabel] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [created, setCreated] = useState<Agent>();
  const settledLabel = useSettled(label, nameCheckDelayMs);
  const check = useQuery({
    queryKey: ["agent-name", settledLabel],
    queryFn: ({ signal }) => checkAgentName(settledLabel, signal),
    enabled: settledLabel !== "",
    staleTime: 5000,
  });
  const checked = label === settledLabel ? check.data : undefined;
  const nameCheck = checked?.isOk() ? checked.value : undefined;
  const invalid = nameCheck?.available === false;

  async function handleCreate() {
    if (!turnstileToken || nameCheck?.available !== true) {
      return;
    }
    setPending(true);
    setError(undefined);
    setCreated(undefined);
    const outcome = await createAgent({ label, turnstileToken });
    setPending(false);
    setTurnstileToken(undefined);
    turnstile.current?.reset();
    outcome.match({
      ok: (agent) => {
        setCreated(agent);
        setLabel("");
        void queryClient.invalidateQueries({ queryKey: agentsKey });
      },
      err: (failure) => setError(failure.message),
    });
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void handleCreate();
      }}
    >
      <FieldGroup>
        <Field data-invalid={invalid || undefined}>
          <FieldLabel htmlFor="agent-label">New Agent name</FieldLabel>
          <Input
            id="agent-label"
            value={label}
            placeholder="weather"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={invalid || undefined}
            onChange={(event) => setLabel(event.target.value)}
          />
          {nameCheck?.available === true ? (
            <FieldDescription>
              <span className="font-mono">{nameCheck.name}</span> is free.
            </FieldDescription>
          ) : nameCheck?.available === false ? (
            <FieldError>{nameCheck.error.message}</FieldError>
          ) : checked?.isErr() ? (
            <FieldError>{checked.error.message}</FieldError>
          ) : (
            <FieldDescription>
              3 to 32 lowercase letters, digits and hyphens. An Agent name never changes and is
              never reused.
            </FieldDescription>
          )}
        </Field>
      </FieldGroup>
      {turnstileSiteKey ? (
        <Turnstile
          ref={turnstile}
          siteKey={turnstileSiteKey}
          onSuccess={setTurnstileToken}
          onExpire={() => setTurnstileToken(undefined)}
          onError={() => setTurnstileToken(undefined)}
        />
      ) : (
        <Alert variant="destructive">
          <AlertTitle>Turnstile isn’t configured</AlertTitle>
          <AlertDescription>Set VITE_TURNSTILE_SITE_KEY to create Agents.</AlertDescription>
        </Alert>
      )}
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Couldn’t create the Agent</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {created ? (
        <Alert>
          <CheckIcon />
          <AlertTitle>
            Created <span className="font-mono">{created.name}</span>
          </AlertTitle>
          <AlertDescription>
            <span>
              Its Receiving Address is{" "}
              <span className="font-mono break-all">{created.receivingAddress}</span> on every
              chain.
            </span>
          </AlertDescription>
        </Alert>
      ) : null}
      <Button
        type="submit"
        className="self-start"
        disabled={nameCheck?.available !== true || !turnstileToken || pending}
      >
        {pending ? <Spinner data-icon="inline-start" /> : null}
        Create Agent
      </Button>
    </form>
  );
}
