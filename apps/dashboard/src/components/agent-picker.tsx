import { cn } from "cn";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Agent } from "@/lib/relayer";

export const allAgents = "all";

export function AgentPicker({
  agents,
  value,
  onChange,
  includeAll = true,
  disabled = false,
  className,
  label = "Agent",
}: {
  agents: Array<Agent>;
  value: string;
  onChange: (value: string) => void;
  includeAll?: boolean;
  disabled?: boolean;
  className?: string;
  label?: string;
}) {
  const items = [
    ...(includeAll ? [{ value: allAgents, label: "All Agents" }] : []),
    ...agents.map((agent) => ({ value: agent.id, label: agent.name })),
  ];
  return (
    <Select
      items={items}
      value={value}
      disabled={disabled}
      onValueChange={(next) => onChange(String(next))}
    >
      <SelectTrigger
        aria-label={label}
        className={cn("min-w-44 disabled:text-muted-foreground disabled:opacity-100", className)}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem
            key={item.value}
            value={item.value}
            className={item.value === allAgents ? undefined : "font-mono text-[13px]"}
          >
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
