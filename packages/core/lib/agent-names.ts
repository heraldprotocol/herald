import { Result, TaggedError } from "better-result";
import { normalize } from "viem/ens";

export const minLabelLength = 3;
export const maxLabelLength = 32;

const reservedLabels = new Set([
  "herald",
  "heraldprotocol",
  "hrld",
  "xhrld",
  "admin",
  "api",
  "pay",
  "support",
  "www",
  "ens",
  "eth",
  "ethereum",
  "uniswap",
  "coinbase",
  "base",
  "arbitrum",
  "circle",
  "usdc",
  "metamask",
  "openwallet",
  "x402",
]);

export class AgentNameLengthError extends TaggedError("AgentNameLengthError")<{
  label: string;
  length: number;
  message: string;
}> {
  constructor(args: { label: string; length: number }) {
    super({
      ...args,
      message: `The Agent name "${args.label}" is ${args.length} characters long. Pick a name of ${minLabelLength} to ${maxLabelLength} characters.`,
    });
  }
}

export class AgentNameNotNormalizableError extends TaggedError("AgentNameNotNormalizableError")<{
  label: string;
  reason: string;
  message: string;
}> {
  constructor(args: { label: string; reason: string }) {
    super({
      ...args,
      message: `The Agent name "${args.label}" isn't a valid ENS name (${args.reason}). Use only lowercase a-z, 0-9 and single hyphens.`,
    });
  }
}

export class AgentNameNotNormalizedError extends TaggedError("AgentNameNotNormalizedError")<{
  label: string;
  normalized: string;
  message: string;
}> {
  constructor(args: { label: string; normalized: string }) {
    super({
      ...args,
      message: `The Agent name "${args.label}" isn't in ENS normal form, which is "${args.normalized}". Submit "${args.normalized}" instead.`,
    });
  }
}

export class AgentNameCharactersError extends TaggedError("AgentNameCharactersError")<{
  label: string;
  message: string;
}> {
  constructor(args: { label: string }) {
    super({
      ...args,
      message: `The Agent name "${args.label}" has a character other than lowercase a-z, 0-9 and -. Pick a name using only those.`,
    });
  }
}

export class AgentNameHyphenError extends TaggedError("AgentNameHyphenError")<{
  label: string;
  message: string;
}> {
  constructor(args: { label: string }) {
    super({
      ...args,
      message: `The Agent name "${args.label}" starts or ends with a hyphen. Move the hyphen inside the name.`,
    });
  }
}

export class AgentNameReservedError extends TaggedError("AgentNameReservedError")<{
  label: string;
  message: string;
}> {
  constructor(args: { label: string }) {
    super({
      ...args,
      message: `The Agent name "${args.label}" is reserved. Pick another name.`,
    });
  }
}

export class AgentNameLooksLikeAddressError extends TaggedError("AgentNameLooksLikeAddressError")<{
  label: string;
  message: string;
}> {
  constructor(args: { label: string }) {
    super({
      ...args,
      message: `The Agent name "${args.label}" looks like a 0x address, which could be mistaken for one. Pick another name.`,
    });
  }
}

export type AgentNameError =
  | AgentNameLengthError
  | AgentNameNotNormalizableError
  | AgentNameNotNormalizedError
  | AgentNameCharactersError
  | AgentNameHyphenError
  | AgentNameReservedError
  | AgentNameLooksLikeAddressError;

export function checkAgentLabel(label: string): Result<string, AgentNameError> {
  const length = label.length;
  if (length < minLabelLength || length > maxLabelLength) {
    return Result.err(new AgentNameLengthError({ label, length }));
  }
  const normalized = Result.try(() => normalize(label));
  if (normalized.isErr()) {
    const reason =
      normalized.error.cause instanceof Error ? normalized.error.cause.message : "unknown";
    return Result.err(new AgentNameNotNormalizableError({ label, reason }));
  }
  if (normalized.value !== label) {
    return Result.err(new AgentNameNotNormalizedError({ label, normalized: normalized.value }));
  }
  if (!/^[a-z0-9-]+$/.test(label)) {
    return Result.err(new AgentNameCharactersError({ label }));
  }
  if (label.startsWith("-") || label.endsWith("-")) {
    return Result.err(new AgentNameHyphenError({ label }));
  }
  if (reservedLabels.has(label)) {
    return Result.err(new AgentNameReservedError({ label }));
  }
  if (label.startsWith("0x") && /^[0-9a-f]+$/.test(label.slice(2).replaceAll("-", ""))) {
    return Result.err(new AgentNameLooksLikeAddressError({ label }));
  }
  return Result.ok(label);
}
