import { CopyButton } from "@/components/brand/marks";
import { Panel } from "@/components/layout";
import { useEnvironment } from "@/lib/queries";

export function QuickStart({ name, titled = true }: { name: string; titled?: boolean }) {
  const environment = useEnvironment();
  const install = "npm install @hrld/x402";
  const code = `import { accepts, createFacilitator } from "@hrld/x402";

const facilitator = createFacilitator({
  apiKey: process.env.HERALD_API_KEY,
});

const options = await accepts({
  name: "${name}",
  price: "$0.01",
  env: "${environment}",
  facilitator,
});`;
  return (
    <Panel className="flex flex-col gap-4 p-6">
      <div className="flex flex-col gap-1">
        {titled ? (
          <h2 className="font-heading text-[1.25rem] leading-tight font-medium tracking-[-0.01em] text-ink">
            Accept Payments
          </h2>
        ) : null}
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Add one <span className="font-mono text-ink">accepts()</span> call to your stock x402
          server. Buyers then pay on any chain Herald supports.
        </p>
      </div>
      <CodeBlock code={install} label="Copy install command" title="Install" />
      <CodeBlock code={code} label="Copy accepts() example" title="Server" />
    </Panel>
  );
}

export function CodeBlock({ code, label, title }: { code: string; label: string; title?: string }) {
  return (
    <div className="overflow-hidden rounded-lg bg-[#0b1020] text-[#dbe6fb] ring-1 ring-white/5 dark:ring-white/10">
      <div className="flex h-9 items-center justify-between gap-3 border-b border-white/10 pr-1.5 pl-4">
        <span className="text-xs font-medium text-[#9aa9c6]">{title}</span>
        <CopyButton
          value={code}
          label={label}
          className="text-[#9fc2ff] hover:bg-white/10 focus-visible:ring-[#9fc2ff]"
        />
      </div>
      <pre className="overflow-x-auto px-4 py-3.5 font-mono text-[12.5px] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}
