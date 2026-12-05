import { Turnstile } from "@marsidev/react-turnstile";
import type { TurnstileInstance } from "@marsidev/react-turnstile";
import { checkAgentLabel } from "@hrld/core/agent-names";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { Result } from "better-result";
import { cn } from "cn";
import { CheckIcon, XIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { RefObject } from "react";
import { toast } from "sonner";
import { Notice } from "@/components/layout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api";
import { fixtureMode } from "@/lib/flags";
import { keys } from "@/lib/queries";
import type { NameCheck, RelayerError } from "@/lib/relayer";

const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

const checkDelayMs = 300;

const suffix = ".xhrld.eth";

type Checked = { label: string; outcome: Result<NameCheck, RelayerError> };

export function CreateAgentDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DialogContent className="gap-5 p-6 sm:max-w-md">
        <DialogHeader className="pr-6">
          <DialogTitle className="font-heading text-[1.375rem] leading-tight text-ink">
            Create an Agent
          </DialogTitle>
          <DialogDescription className="leading-relaxed text-pretty">
            Creating an Agent is free and deploys nothing. Its Receiving Address can take Payments
            on every chain right away.
          </DialogDescription>
        </DialogHeader>
        <CreateAgentForm />
      </DialogContent>
    </Dialog>
  );
}

function normalize(value: string): string {
  return value.toLowerCase().replaceAll(/\s/g, "");
}

function alternativesTo(label: string): Array<string> {
  return [`${label}-api`, `${label}-2`, `get-${label}`]
    .filter((candidate) => checkAgentLabel(candidate).isOk())
    .slice(0, 3);
}

function CreateAgentForm() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const turnstile = useRef<TurnstileInstance>(null);
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const statusId = useId();
  const rulesId = useId();
  const [label, setLabel] = useState("");
  const [checked, setChecked] = useState<Checked>();
  const [token, setToken] = useState<string | undefined>(fixtureMode ? "fixture" : undefined);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (label === "") {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void api.checkName(label, controller.signal).then((outcome) => {
        if (!controller.signal.aborted) {
          setChecked({ label, outcome });
        }
      });
    }, checkDelayMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [label]);

  const current = checked?.label === label ? checked.outcome : undefined;
  const nameCheck = current?.isOk() ? current.value : undefined;
  const refusal = nameCheck?.available === false ? nameCheck.error.message : undefined;
  const taken = nameCheck?.available === false && nameCheck.error.code === "name_taken";
  const alternatives = taken ? alternativesTo(label) : [];
  const failure = current?.isErr() ? current.error.message : undefined;
  const checking = label !== "" && current === undefined;
  const free = nameCheck?.available === true ? nameCheck.name : undefined;
  const invalid = refusal !== undefined;

  async function create() {
    if (free === undefined || token === undefined) {
      return;
    }
    setPending(true);
    setError(undefined);
    const outcome = await api.createAgent({ label, turnstileToken: token });
    if (outcome.isErr()) {
      setPending(false);
      setError(outcome.error.message);
      if (!fixtureMode) {
        setToken(undefined);
        turnstile.current?.reset();
      }
      return;
    }
    const agent = outcome.value;
    await queryClient.invalidateQueries({ queryKey: keys.agents });
    toast.success(`Created ${agent.name}`);
    await navigate({ to: "/agents/$agentId", params: { agentId: agent.id } });
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void create();
      }}
    >
      <Field data-invalid={invalid || undefined} className="gap-2">
        <FieldLabel htmlFor={inputId} className="text-ink">
          Agent name
        </FieldLabel>
        <InputGroup className="h-11 bg-card">
          <InputGroupInput
            ref={input}
            id={inputId}
            value={label}
            placeholder="weather"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={32}
            aria-invalid={invalid || undefined}
            aria-describedby={`${statusId} ${rulesId}`}
            className="h-full pl-3 font-mono text-[15px] text-ink"
            onChange={(event) => {
              setLabel(normalize(event.target.value));
              setError(undefined);
            }}
          />
          <InputGroupAddon align="inline-end" className="pr-3">
            <InputGroupText className="font-mono text-[15px]">{suffix}</InputGroupText>
          </InputGroupAddon>
        </InputGroup>
        <FieldDescription id={rulesId} className="text-[13px]">
          3 to 32 lowercase letters, digits or hyphens. Names never change.
        </FieldDescription>
        <p
          id={statusId}
          aria-live="polite"
          className={cn(
            "flex min-h-5 flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] font-medium",
            free !== undefined && "text-success",
            (invalid || failure !== undefined) && "text-destructive",
            checking && "text-muted-foreground",
          )}
        >
          {checking ? (
            <>
              <Spinner className="size-3.5" />
              Checking…
            </>
          ) : null}
          {free === undefined ? null : (
            <>
              <CheckIcon aria-hidden className="size-3.5" />
              <span>
                <span className="font-mono">{free}</span> is free
              </span>
            </>
          )}
          {taken ? (
            <>
              <XIcon aria-hidden className="size-3.5 shrink-0" />
              <span>
                <span className="font-mono">
                  {label}
                  {suffix}
                </span>{" "}
                is taken.
              </span>
              {alternatives.length > 0 ? (
                <span className="text-muted-foreground">
                  Try{" "}
                  {alternatives.map((alternative, index) => (
                    <span key={alternative}>
                      {index === 0 ? "" : index === alternatives.length - 1 ? " or " : ", "}
                      <button
                        type="button"
                        className="rounded-sm font-mono text-link underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => {
                          setLabel(alternative);
                          setError(undefined);
                          input.current?.focus();
                        }}
                      >
                        {alternative}
                      </button>
                    </span>
                  ))}
                  .
                </span>
              ) : null}
            </>
          ) : null}
          {(refusal === undefined || taken) && failure === undefined ? null : (
            <>
              <XIcon aria-hidden className="size-3.5 shrink-0" />
              {refusal ?? failure}
            </>
          )}
        </p>
      </Field>
      <PersonCheck turnstile={turnstile} onToken={setToken} />
      {error === undefined ? null : (
        <Notice tone="danger" title="Couldn’t create the Agent">
          {error}
        </Notice>
      )}
      <DialogFooter className="-mx-6 -mb-6 px-6 py-4">
        <DialogClose render={<Button type="button" variant="outline" className="h-9 px-4" />}>
          Cancel
        </DialogClose>
        <Button
          type="submit"
          className="h-9 px-4 active:scale-[0.98]"
          disabled={free === undefined || token === undefined || pending}
        >
          {pending ? <Spinner data-icon="inline-start" /> : null}
          {pending ? "Creating…" : "Create Agent"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function PersonCheck({
  turnstile,
  onToken,
}: {
  turnstile: RefObject<TurnstileInstance | null>;
  onToken: (token: string | undefined) => void;
}) {
  if (fixtureMode) {
    return null;
  }
  if (!turnstileSiteKey) {
    return (
      <Notice tone="danger" title="Turnstile isn’t configured">
        Set VITE_TURNSTILE_SITE_KEY to create Agents.
      </Notice>
    );
  }
  return (
    <Turnstile
      ref={turnstile}
      siteKey={turnstileSiteKey}
      options={{ size: "flexible" }}
      onSuccess={onToken}
      onExpire={() => onToken(undefined)}
      onError={() => onToken(undefined)}
    />
  );
}
