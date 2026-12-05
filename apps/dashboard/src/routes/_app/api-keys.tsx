import { createFileRoute } from "@tanstack/react-router";
import { EllipsisIcon, PlusIcon } from "lucide-react";
import { useId, useState } from "react";
import { CreateKey } from "@/components/api-keys/create-key";
import {
  KeyPrefix,
  KeyRow,
  KeyRowsEmpty,
  KeyRowsLoading,
  KeysTable,
  When,
} from "@/components/api-keys/keys-table";
import { RevokeKey } from "@/components/api-keys/revoke-key";
import { StatusMark } from "@/components/brand/status";
import { Notice, Page, PageHeader, Section, Soon } from "@/components/layout";
import { CodeBlock } from "@/components/quick-start";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { comingSoon, flags } from "@/lib/flags";
import { useApiKeys } from "@/lib/queries";
import type { ApiKey } from "@/lib/relayer";

export const Route = createFileRoute("/_app/api-keys")({
  component: ApiKeys,
});

const activeLimit = 10;

const description =
  "Your server sends an API key to Herald’s Facilitator. Keys work on mainnet and testnet alike.";

function ApiKeys() {
  return (
    <Page>
      {flags.apiKeyManagement ? <ManagedKeys /> : <SignupKey />}
      <Usage />
    </Page>
  );
}

function ManagedKeys() {
  const query = useApiKeys();
  const capId = useId();
  const [target, setTarget] = useState<ApiKey>();
  const [revoking, setRevoking] = useState(false);
  const list = query.data?.isOk() ? query.data.value : [];
  const active = list
    .filter((key) => key.revokedAt === null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const revoked = list
    .filter((key) => key.revokedAt !== null)
    .sort((a, b) => (b.revokedAt ?? "").localeCompare(a.revokedAt ?? ""));
  const loading = query.data === undefined;
  const full = active.length >= activeLimit;

  return (
    <>
      <PageHeader
        title="API keys"
        description={description}
        actions={<CreateKey disabled={loading || full} describedBy={full ? capId : undefined} />}
      />
      <div className="flex flex-col gap-4">
        {loading ? (
          <Skeleton className="h-5 w-48" />
        ) : (
          <p id={capId} className="text-sm text-muted-foreground" aria-live="polite">
            {full ? (
              <>
                <span className="font-semibold text-ink tabular-nums">{active.length}</span> active
                keys, the most you can hold. Revoke one to create another.
              </>
            ) : (
              <>
                <span className="font-semibold text-ink tabular-nums">{active.length}</span> of{" "}
                {activeLimit} active keys
                {revoked.length > 0 ? `, ${revoked.length} revoked` : ""}
              </>
            )}
          </p>
        )}
        {query.data?.isErr() ? (
          <Notice
            tone="danger"
            title="Couldn’t load API keys"
            action={
              <Button variant="outline" onClick={() => void query.refetch()}>
                Try again
              </Button>
            }
          >
            {query.data.error.message}
          </Notice>
        ) : (
          <KeysTable>
            {loading ? <KeyRowsLoading /> : null}
            {!loading && list.length === 0 ? (
              <KeyRowsEmpty>No API keys yet. Create one for your server.</KeyRowsEmpty>
            ) : null}
            {[...active, ...revoked].map((key) => (
              <KeyRow
                key={key.id}
                name={key.name}
                secret={<KeyPrefix prefix={key.prefix} />}
                created={<When at={key.createdAt} />}
                brief={
                  <>
                    <KeyPrefix prefix={key.prefix} />
                    <span>
                      Created <When at={key.createdAt} />
                    </span>
                  </>
                }
                lastUsed={<When at={key.lastUsedAt} />}
                status={
                  key.revokedAt === null ? (
                    <StatusMark tone="success" label="Active" />
                  ) : (
                    <StatusMark tone="muted" label="Revoked" />
                  )
                }
                revoked={key.revokedAt !== null}
                action={
                  key.revokedAt === null ? (
                    <RowMenu
                      name={key.name}
                      onRevoke={() => {
                        setTarget(key);
                        setRevoking(true);
                      }}
                    />
                  ) : null
                }
              />
            ))}
          </KeysTable>
        )}
      </div>
      <RevokeKey
        target={target}
        open={revoking}
        last={active.length === 1 && target?.revokedAt === null}
        onOpenChange={setRevoking}
      />
    </>
  );
}

function RowMenu({ name, onRevoke }: { name: string; onRevoke: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${name}`}
            className="text-muted-foreground data-popup-open:bg-muted data-popup-open:text-foreground"
          />
        }
      >
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-36">
        <DropdownMenuItem variant="destructive" onClick={onRevoke}>
          Revoke
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SignupKey() {
  return (
    <>
      <PageHeader
        title="API keys"
        description={description}
        actions={
          <>
            <Soon>{comingSoon}</Soon>
            <Button disabled className="h-9 gap-1.5 px-4">
              <PlusIcon />
              Create API key
            </Button>
          </>
        }
      />
      <KeysTable>
        <KeyRow
          name="Default"
          secret={<span className="text-muted-foreground">Shown once at signup</span>}
          created="At signup"
          brief="Shown once at signup"
          lastUsed="Not tracked yet"
          status={<StatusMark tone="success" label="Active" />}
          action={
            <span className="inline-flex items-center gap-2">
              <Soon className="hidden sm:inline-flex">{comingSoon}</Soon>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled
                aria-label="Actions for Default"
                className="text-muted-foreground"
              >
                <EllipsisIcon />
              </Button>
            </span>
          }
        />
      </KeysTable>
    </>
  );
}

function Usage() {
  return (
    <Section id="use-key-heading" title="Use a key" className="max-w-2xl">
      <p className="text-[15px] leading-relaxed text-pretty text-muted-foreground">
        Keep the key on your server as{" "}
        <span className="font-mono text-[13px] text-ink">HERALD_API_KEY</span> and pass it to{" "}
        <span className="font-mono text-[13px] text-ink">createFacilitator()</span> from{" "}
        <span className="font-mono text-[13px] text-ink">@hrld/x402</span>, never to code that runs
        in a browser.
      </p>
      <CodeBlock
        code="const facilitator = createFacilitator({ apiKey: process.env.HERALD_API_KEY });"
        label="Copy createFacilitator() example"
        title="Server"
      />
    </Section>
  );
}
