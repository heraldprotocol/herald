import { TaggedError } from "better-result";

export class SwapUnavailableError extends TaggedError("SwapUnavailableError")<{
  chainName: string;
  message: string;
}> {
  constructor(args: { chainName: string; stablecoin: string }) {
    super({
      chainName: args.chainName,
      message: `Herald can't swap on ${args.chainName}, because the Operator contract pins no Uniswap router there. Withdraw ${args.stablecoin} instead.`,
    });
  }
}

export class UnknownTokenError extends TaggedError("UnknownTokenError")<{
  chainName: string;
  token: string;
  message: string;
}> {
  constructor(args: { chainName: string; token: string }) {
    super({
      ...args,
      message: `${args.token} isn't an ERC-20 token on ${args.chainName}: it has no decimals or symbol. Nothing was built. Check the token address.`,
    });
  }
}

export class NotClassicRouteError extends TaggedError("NotClassicRouteError")<{
  routing: string;
  message: string;
}> {
  constructor(args: { routing: string }) {
    super({
      ...args,
      message: `Uniswap offered a ${args.routing} route, and a swap on one chain needs a CLASSIC route. Nothing was sent onchain.`,
    });
  }
}

export class NotBridgeRouteError extends TaggedError("NotBridgeRouteError")<{
  routing: string;
  message: string;
}> {
  constructor(args: { routing: string }) {
    super({
      ...args,
      message: `Uniswap offered a ${args.routing} route, and a Transfer between chains needs a BRIDGE route of the stablecoin. Nothing was sent onchain.`,
    });
  }
}

export class AcrossStatusError extends TaggedError("AcrossStatusError")<{
  originChainId: number;
  cause: unknown;
  message: string;
}> {
  constructor(args: { originChainId: number; cause: unknown }) {
    super({
      ...args,
      message: `Across couldn't report a deposit from chain ${args.originChainId} right now.`,
    });
  }
}

export class SwapValueError extends TaggedError("SwapValueError")<{
  value: bigint;
  message: string;
}> {
  constructor(args: { value: bigint }) {
    super({
      ...args,
      message: `Uniswap's transaction asks for ${args.value} wei of native value, and the Operator contract only moves the stablecoin it pulls. Nothing was sent onchain.`,
    });
  }
}

export class NotSetUpError extends TaggedError("NotSetUpError")<{
  chainName: string;
  message: string;
}> {
  constructor(args: { chainName: string }) {
    super({
      ...args,
      message: `The Receiving Address isn't set up on ${args.chainName} yet. Set it up there first, then withdraw.`,
    });
  }
}

export class TransferBelowMinimumError extends TaggedError("TransferBelowMinimumError")<{
  chainName: string;
  minimumCents: number;
  message: string;
}> {
  constructor(
    args: { chainName: string; minimumCents: number } & ({ balance: string } | { amount: string }),
  ) {
    const minimum = `$${(args.minimumCents / 100).toFixed(2)}`;
    const found =
      "amount" in args
        ? `${args.amount} was asked for on ${args.chainName}`
        : `the Agent holds ${args.balance} on ${args.chainName}`;
    super({
      chainName: args.chainName,
      minimumCents: args.minimumCents,
      message: `A Transfer must move at least ${minimum}, and ${found}. Nothing was built.`,
    });
  }
}

export class AmountTooLargeError extends TaggedError("AmountTooLargeError")<{
  chainName: string;
  message: string;
}> {
  constructor(
    args: { chainName: string; amount: string } & (
      | { holds: "on_chain"; balance: string }
      | { holds: "in_parts"; balance: string }
      | { holds: "unsplittable"; nearest: string }
    ),
  ) {
    const message =
      args.holds === "unsplittable"
        ? `Herald can't make ${args.amount} from parts of at least $1 on ${args.chainName}. Ask for ${args.nearest} instead. Nothing was built.`
        : `The Agent holds ${args.balance}${args.holds === "in_parts" ? " in parts of at least $1" : ""} on ${args.chainName}, less than the ${args.amount} asked for. Nothing was built.`;
    super({ chainName: args.chainName, message });
  }
}

export class WithdrawalLimitReachedError extends TaggedError("WithdrawalLimitReachedError")<{
  limit: number;
  message: string;
}> {
  constructor(args: { limit: number }) {
    super({
      ...args,
      message: `This Agent has made ${args.limit} Withdrawals in the last 24 hours, the most allowed. Nothing was built. Try again later.`,
    });
  }
}

export class WithdrawalNotFoundError extends TaggedError("WithdrawalNotFoundError")<{
  withdrawalId: string;
  message: string;
}> {
  constructor(args: { withdrawalId: string }) {
    super({ ...args, message: `This Agent has no Withdrawal with the ID ${args.withdrawalId}.` });
  }
}

export class WithdrawalExpiredError extends TaggedError("WithdrawalExpiredError")<{
  withdrawalId: string;
  message: string;
}> {
  constructor(args: { withdrawalId: string }) {
    super({
      ...args,
      message:
        "This Withdrawal expired 30 minutes after it was built, so it can't be approved. Nothing moved. Build a new one.",
    });
  }
}

export class ApprovalTooLateError extends TaggedError("ApprovalTooLateError")<{
  withdrawalId: string;
  message: string;
}> {
  constructor(args: { withdrawalId: string; marginMinutes: number }) {
    super({
      withdrawalId: args.withdrawalId,
      message: `This Withdrawal bridges from other chains, and its bridges need more than the ${args.marginMinutes} minutes left before its deadline. Nothing moved. Build a new one.`,
    });
  }
}

export class AlreadyApprovedError extends TaggedError("AlreadyApprovedError")<{
  withdrawalId: string;
  message: string;
}> {
  constructor(args: { withdrawalId: string }) {
    super({ ...args, message: "This Withdrawal is already approved. Nothing changed." });
  }
}

export class WrongApprovalSignerError extends TaggedError("WrongApprovalSignerError")<{
  signer: string;
  message: string;
}> {
  constructor(args: { signer: string }) {
    super({
      ...args,
      message: `The Approval isn't a signature by your Signer, ${args.signer}, over this Withdrawal. Nothing moved. Sign it with your Signer.`,
    });
  }
}

export class RunNotSentError extends TaggedError("RunNotSentError")<{
  chainId: number;
  reason: string;
  message: string;
}> {
  constructor(args: { chainId: number; reason: string }) {
    super({
      ...args,
      message: `The Relayer couldn't send run on chain ${args.chainId}: ${args.reason}`,
    });
  }
}

export class RunRefusedError extends TaggedError("RunRefusedError")<{
  chainId: number;
  reason: string;
  message: string;
}> {
  constructor(args: { chainId: number; reason: string }) {
    super({ ...args, message: `The Operator contract refused the Transfer: ${args.reason}` });
  }
}

export class WithdrawalRunUnavailableError extends TaggedError("WithdrawalRunUnavailableError")<{
  withdrawalId: string;
  cause: unknown;
  message: string;
}> {
  constructor(args: { withdrawalId: string; cause: unknown }) {
    super({
      ...args,
      message: `The Durable Object that runs Withdrawal ${args.withdrawalId} couldn't be woken.`,
    });
  }
}

export class QuoteRateLimitedError extends TaggedError("QuoteRateLimitedError")<{
  message: string;
}> {
  constructor() {
    super({
      message:
        "Too many Withdrawal quotes from this Signer in the last minute. Nothing was quoted. Wait a minute and retry.",
    });
  }
}

export class QuoteRateLimiterUnavailableError extends TaggedError(
  "QuoteRateLimiterUnavailableError",
)<{
  cause: unknown;
  message: string;
}> {
  constructor(args: { cause: unknown }) {
    super({
      ...args,
      message: "The Rate Limiting binding failed, so nothing was quoted. Retry shortly.",
    });
  }
}
