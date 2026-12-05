import { Button } from "@/components/ui/button";

export function Pager({
  page,
  pages,
  hasNext,
  onPage,
}: {
  page: number;
  pages?: number | undefined;
  hasNext?: boolean | undefined;
  onPage: (page: number) => void;
}) {
  const last = pages === undefined ? hasNext !== true : page >= pages;
  return (
    <nav aria-label="Payments pages" className="flex items-center gap-3">
      <p className="text-[13px] text-muted-foreground tabular-nums" aria-live="polite">
        Page {page}
        {pages === undefined ? null : ` of ${pages}`}
      </p>
      <div className="flex items-center gap-1.5">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button variant="outline" size="sm" disabled={last} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}
