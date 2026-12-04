import { TaggedError } from "better-result";

export class AgentNameTakenError extends TaggedError("AgentNameTakenError")<{
  label: string;
  message: string;
}> {
  constructor(args: { label: string }) {
    super({
      ...args,
      message: `The Agent name "${args.label}" is taken. Agent names are never reused. Pick another name.`,
    });
  }
}

export class AgentLimitReachedError extends TaggedError("AgentLimitReachedError")<{
  limit: number;
  message: string;
}> {
  constructor(args: { limit: number }) {
    super({
      ...args,
      message: `You already have ${args.limit} Agents, the most a Provider can have. Nothing was created.`,
    });
  }
}

export class DailyLimitReachedError extends TaggedError("DailyLimitReachedError")<{
  limit: number;
  message: string;
}> {
  constructor(args: { limit: number }) {
    super({
      ...args,
      message: `Your IP address has created ${args.limit} Agents today, the most allowed per day. Nothing was created. Try again tomorrow (UTC).`,
    });
  }
}

export class RateLimitedError extends TaggedError("RateLimitedError")<{
  scope: "ip" | "signer";
  message: string;
}> {
  constructor(args: { scope: "ip" | "signer" }) {
    super({
      ...args,
      message: `Too many Agent creations from this ${args.scope === "ip" ? "IP address" : "Signer"} in the last minute. Nothing was created. Wait a minute and retry.`,
    });
  }
}

export class RateLimiterUnavailableError extends TaggedError("RateLimiterUnavailableError")<{
  cause: unknown;
  message: string;
}> {
  constructor(args: { cause: unknown }) {
    super({
      ...args,
      message: "The Rate Limiting binding failed, so the Agent was not created. Retry shortly.",
    });
  }
}

export class AgentCreationConflictError extends TaggedError("AgentCreationConflictError")<{
  message: string;
}> {
  constructor() {
    super({
      message:
        "Another Agent was being created for you at the same time, so this one was not created. Retry.",
    });
  }
}

export class AgentNotFoundError extends TaggedError("AgentNotFoundError")<{
  agentId: string;
  message: string;
}> {
  constructor(args: { agentId: string }) {
    super({
      ...args,
      message: `You have no Agent with the ID ${args.agentId}.`,
    });
  }
}
