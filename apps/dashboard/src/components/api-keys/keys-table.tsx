import { cn } from "cn";
import type { ReactNode } from "react";
import { Panel } from "@/components/layout";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatAgo, formatDateTime } from "@/lib/format";

const columns = 6;

export function KeysTable({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <Panel className="overflow-x-auto">
      <table className="w-full text-sm md:min-w-[720px] md:table-fixed">
        <colgroup>
          <col />
          <col className="md:w-36" />
          <col className="md:w-32" />
          <col className="md:w-32" />
          <col className="md:w-28" />
          <col className={wide ? "md:w-52" : "md:w-16"} />
        </colgroup>
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th scope="col" className="px-5 py-3 font-medium">
              Name
            </th>
            <th scope="col" className="hidden px-3 py-3 font-medium md:table-cell">
              Key
            </th>
            <th scope="col" className="hidden px-3 py-3 font-medium md:table-cell">
              Created
            </th>
            <th scope="col" className="hidden px-3 py-3 font-medium md:table-cell">
              Last used
            </th>
            <th scope="col" className="px-3 py-3 font-medium">
              Status
            </th>
            <th scope="col" className="px-5 py-3 text-right font-medium">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </Panel>
  );
}

export function KeyRow({
  name,
  secret,
  created,
  lastUsed,
  status,
  action,
  brief,
  revoked = false,
}: {
  name: string;
  brief: ReactNode;
  secret: ReactNode;
  created: ReactNode;
  lastUsed: ReactNode;
  status: ReactNode;
  action: ReactNode;
  revoked?: boolean;
}) {
  return (
    <tr
      className={cn(
        "transition-[background-color,opacity] duration-200 ease-out hover:bg-accent/40",
        revoked && "text-muted-foreground",
      )}
    >
      <td className="py-3.5 pr-3 pl-5">
        <span
          className={cn(
            "block max-w-56 truncate font-medium text-ink",
            revoked && "line-through decoration-ink/40",
          )}
        >
          {name}
        </span>
        <span className="mt-1 flex flex-col items-start gap-0.5 text-xs text-muted-foreground md:hidden">
          {brief}
        </span>
      </td>
      <td className="hidden px-3 py-3.5 whitespace-nowrap md:table-cell">{secret}</td>
      <td className="hidden px-3 py-3.5 whitespace-nowrap text-muted-foreground md:table-cell">
        {created}
      </td>
      <td className="hidden px-3 py-3.5 whitespace-nowrap text-muted-foreground md:table-cell">
        {lastUsed}
      </td>
      <td className="px-3 py-3.5">{status}</td>
      <td className="py-2.5 pr-3 pl-1 text-right md:pr-5">{action}</td>
    </tr>
  );
}

export function KeyPrefix({ prefix }: { prefix: string | null }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className="micr cursor-default text-[13px] tracking-[0.08em] text-ink">
            {prefix === null ? "hrld_" : prefix}…
          </span>
        }
      />
      <TooltipContent>Herald only shows a key once, when you create it.</TooltipContent>
    </Tooltip>
  );
}

export function When({ at, never = "Never" }: { at: string | null; never?: string }) {
  if (at === null) {
    return <span>{never}</span>;
  }
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="cursor-default">{formatAgo(at)}</span>} />
      <TooltipContent>{formatDateTime(at)}</TooltipContent>
    </Tooltip>
  );
}

export function KeyRowsLoading() {
  return Array.from({ length: 2 }, (_, index) => (
    <tr key={index}>
      <td colSpan={columns} className="px-5 py-3.5">
        <Skeleton className="h-5 w-full" />
      </td>
    </tr>
  ));
}

export function KeyRowsEmpty({ children }: { children: ReactNode }) {
  return (
    <tr>
      <td colSpan={columns} className="px-5 py-10 text-center text-muted-foreground">
        {children}
      </td>
    </tr>
  );
}
