import { TaggedError } from "better-result";

export class TransactionNotSentError extends TaggedError("TransactionNotSentError")<{
  chainId: number;
  reason: string;
  message: string;
}> {
  constructor(args: { chainId: number; reason: string }) {
    super({
      ...args,
      message: `The Relayer couldn't send its transaction on chain ${args.chainId}: ${args.reason}`,
    });
  }
}
