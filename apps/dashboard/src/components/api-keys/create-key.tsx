import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useId, useState } from "react";
import type { FormEvent } from "react";
import { toast } from "sonner";
import { CopyButton } from "@/components/brand/marks";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

const nameLimit = 48;

type Created = { name: string; secret: string };

export function CreateKey({
  disabled,
  describedBy,
}: {
  disabled: boolean;
  describedBy?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<Created>();
  const [stored, setStored] = useState(false);
  const locked = created !== undefined && !stored;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && locked) {
          return;
        }
        setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) {
          setCreated(undefined);
          setStored(false);
        }
      }}
      disablePointerDismissal={created !== undefined}
    >
      <DialogTrigger
        disabled={disabled}
        aria-describedby={describedBy}
        render={<Button className="h-9 gap-1.5 px-4 active:scale-[0.98]" />}
      >
        <PlusIcon />
        Create API key
      </DialogTrigger>
      <DialogContent className="gap-5 p-6 sm:max-w-md" showCloseButton={!locked}>
        {created ? (
          <Reveal created={created} stored={stored} onStored={setStored} />
        ) : (
          <NameForm onCreated={setCreated} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function NameForm({ onCreated }: { onCreated: (created: Created) => void }) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string>();
  const create = useMutation({
    mutationFn: (value: string) => api.createApiKey(value),
    onSuccess: (result) => {
      if (result.isErr()) {
        setProblem(result.error.message);
        return;
      }
      void queryClient.invalidateQueries({ queryKey: keys.apiKeys });
      toast.success(`Created the API key “${result.value.apiKey.name}”`);
      onCreated({ name: result.value.apiKey.name, secret: result.value.secret });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = name.trim();
    if (value === "") {
      setProblem("Name the key before you create it.");
      return;
    }
    setProblem(undefined);
    create.mutate(value);
  }

  return (
    <>
      <DialogHeader className="pr-6">
        <DialogTitle className="font-heading text-[1.375rem] leading-tight text-ink">
          Create an API key
        </DialogTitle>
        <DialogDescription className="leading-relaxed text-pretty">
          Herald shows the key once, right after you create it. It works on mainnet and testnet.
        </DialogDescription>
      </DialogHeader>
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <Field data-invalid={problem === undefined ? undefined : true} className="gap-2">
          <FieldLabel htmlFor={inputId} className="text-ink">
            Name
          </FieldLabel>
          <Input
            id={inputId}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setProblem(undefined);
            }}
            placeholder="Production server"
            required
            maxLength={nameLimit}
            autoComplete="off"
            aria-invalid={problem === undefined ? undefined : true}
            aria-describedby={problem === undefined ? hintId : `${errorId} ${hintId}`}
            className="h-10 bg-card text-[15px]"
          />
          {problem === undefined ? null : <FieldError id={errorId}>{problem}</FieldError>}
          <FieldDescription id={hintId} className="text-[13px]">
            Name it after the server that uses it, so you know which key to revoke later.
          </FieldDescription>
        </Field>
        <DialogFooter className="-mx-6 -mb-6 px-6 py-4">
          <DialogClose render={<Button type="button" variant="outline" className="h-9 px-4" />}>
            Cancel
          </DialogClose>
          <Button
            type="submit"
            disabled={create.isPending}
            className="h-9 gap-1.5 px-4 active:scale-[0.98]"
          >
            {create.isPending ? <Spinner className="size-3.5" /> : null}
            {create.isPending ? "Creating key…" : "Create key"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

function Reveal({
  created,
  stored,
  onStored,
}: {
  created: Created;
  stored: boolean;
  onStored: (stored: boolean) => void;
}) {
  const checkId = useId();
  return (
    <div className="flex flex-col gap-5 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
      <DialogHeader className="pr-6">
        <DialogTitle className="font-heading text-[1.375rem] leading-tight text-ink">
          Copy the key for {created.name}
        </DialogTitle>
        <DialogDescription className="leading-relaxed text-pretty">
          This is the only time Herald shows this key. Store it in your server’s secrets now.
        </DialogDescription>
      </DialogHeader>
      <div className="flex items-start gap-2 rounded-lg border border-border bg-background py-2 pr-2 pl-3.5">
        <code className="min-w-0 flex-1 py-1 font-mono text-[13px] leading-relaxed break-all text-ink select-all">
          {created.secret}
        </code>
        <CopyButton value={created.secret} label="Copy API key" className="shrink-0">
          Copy
        </CopyButton>
      </div>
      <Field orientation="horizontal" className="gap-2.5">
        <Checkbox id={checkId} checked={stored} onCheckedChange={(checked) => onStored(checked)} />
        <FieldLabel htmlFor={checkId} className="font-normal text-ink">
          I’ve stored this key somewhere safe
        </FieldLabel>
      </Field>
      <DialogFooter className="-mx-6 -mb-6 px-6 py-4">
        <DialogClose
          disabled={!stored}
          render={<Button className="h-9 px-5 active:scale-[0.98]" />}
        >
          Done
        </DialogClose>
      </DialogFooter>
    </div>
  );
}
