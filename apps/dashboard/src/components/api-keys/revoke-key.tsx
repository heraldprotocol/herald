import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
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
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";
import type { ApiKey } from "@/lib/relayer";

export function RevokeKey({
  target,
  open,
  last,
  onOpenChange,
}: {
  target: ApiKey | undefined;
  open: boolean;
  last: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [problem, setProblem] = useState<string>();
  const revoke = useMutation({
    mutationFn: (id: string) => api.revokeApiKey(id),
    onSuccess: (result) => {
      if (result.isErr()) {
        setProblem(result.error.message);
        return;
      }
      void queryClient.invalidateQueries({ queryKey: keys.apiKeys });
      toast.success(`Revoked the API key “${result.value.name}”`);
      onOpenChange(false);
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!revoke.isPending) {
          onOpenChange(next);
        }
      }}
      onOpenChangeComplete={(next) => {
        if (!next) {
          setProblem(undefined);
        }
      }}
    >
      <DialogContent className="gap-5 p-6 sm:max-w-md">
        <DialogHeader className="pr-6">
          <DialogTitle className="font-heading text-[1.375rem] leading-tight text-ink">
            Revoke {target?.name}?
          </DialogTitle>
          <DialogDescription className="leading-relaxed text-pretty">
            Servers using it stop getting Payments settled by Herald’s Facilitator right away. This
            can’t be undone.
          </DialogDescription>
        </DialogHeader>
        {last ? (
          <p className="rounded-lg border border-warning/40 bg-warning/8 px-3.5 py-3 text-[13px] leading-relaxed text-warning">
            It’s your last active key, so Herald’s Facilitator will refuse your server until you
            create a new one.
          </p>
        ) : null}
        {problem === undefined ? null : (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        <DialogFooter className="-mx-6 -mb-6 px-6 py-4">
          <DialogClose
            disabled={revoke.isPending}
            render={<Button type="button" variant="outline" className="h-9 px-4" />}
          >
            Cancel
          </DialogClose>
          <Button
            variant="destructive"
            disabled={revoke.isPending || target === undefined}
            onClick={() => {
              if (target) {
                setProblem(undefined);
                revoke.mutate(target.id);
              }
            }}
            className="h-9 gap-1.5 px-4 active:scale-[0.98]"
          >
            {revoke.isPending ? <Spinner className="size-3.5" /> : null}
            {revoke.isPending ? "Revoking key…" : "Revoke key"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
