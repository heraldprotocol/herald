import { TaggedError } from "better-result";

export class AgentNotFoundError extends TaggedError("AgentNotFoundError")<{
  agentId: string;
  message: string;
}> {
  constructor(args: { agentId: string }) {
    super({ ...args, message: `You have no Agent with the ID ${args.agentId}.` });
  }
}

export class ChainNotFoundError extends TaggedError("ChainNotFoundError")<{
  chainId: string;
  message: string;
}> {
  constructor(args: { chainId: string }) {
    super({
      ...args,
      message: `Chain ${args.chainId} isn't a chain Herald supports in an enabled Environment.`,
    });
  }
}

export class ChainUnavailableError extends TaggedError("ChainUnavailableError")<{
  chainName: string;
  cause: unknown;
  message: string;
}> {
  constructor(args: { chainName: string; cause: unknown }) {
    super({
      ...args,
      message: `Herald can't reach ${args.chainName} right now. Nothing was sent. Retry shortly.`,
    });
  }
}

export class NotDeployedError extends TaggedError("NotDeployedError")<{
  chainName: string;
  message: string;
}> {
  constructor(args: { chainName: string }) {
    super({
      ...args,
      message: `The Receiving Address isn't deployed on ${args.chainName} yet, so it can't be set up. Deploy it first.`,
    });
  }
}

export class SetupChangedError extends TaggedError("SetupChangedError")<{
  chainName: string;
  message: string;
}> {
  constructor(args: { chainName: string }) {
    super({
      ...args,
      message: `The Receiving Address's setup on ${args.chainName} changed since these messages were built. Nothing was submitted. Start the setup again.`,
    });
  }
}

export class SetupDeadlineError extends TaggedError("SetupDeadlineError")<{
  message: string;
}> {
  constructor() {
    super({
      message:
        "The setup messages expired or name a deadline Herald didn't issue. Nothing was submitted. Start the setup again.",
    });
  }
}

export type TransactionFailure = "not_sent" | "reverted" | "inner_call_failed" | "unconfirmed";

export class TransactionFailedError extends TaggedError("TransactionFailedError")<{
  chainName: string;
  action: string;
  failure: TransactionFailure;
  detail: string;
  message: string;
}> {
  constructor(args: {
    chainName: string;
    action: string;
    failure: TransactionFailure;
    detail: string;
  }) {
    super({
      ...args,
      message: `The Relayer's transaction to ${args.action} on ${args.chainName} failed. Retry. Steps that already went through are kept.`,
    });
  }
}
