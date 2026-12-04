import { TaggedError } from "better-result";

export class MalformedSignInMessageError extends TaggedError("MalformedSignInMessageError")<{
  reason: string;
  message: string;
}> {
  constructor(args: { reason: string }) {
    super({
      ...args,
      message: `The sign-in message is not a usable Sign-In with Ethereum message: ${args.reason}. Nothing was created. Build the message with the nonce from POST /session/nonce and sign it again.`,
    });
  }
}

export class SignInDomainMismatchError extends TaggedError("SignInDomainMismatchError")<{
  expected: string;
  received: string;
  message: string;
}> {
  constructor(args: { expected: string; received: string }) {
    super({
      ...args,
      message: `The sign-in message names the domain ${args.received}, but it was sent to ${args.expected}. Nothing was created. Sign a message for ${args.expected}.`,
    });
  }
}

export class SignInMessageExpiredError extends TaggedError("SignInMessageExpiredError")<{
  expiredAt: string;
  message: string;
}> {
  constructor(args: { expiredAt: string }) {
    super({
      ...args,
      message: `The sign-in message expired at ${args.expiredAt}. Nothing was created. Request a new nonce and sign a new message.`,
    });
  }
}

export class SignInMessageNotYetValidError extends TaggedError("SignInMessageNotYetValidError")<{
  notBefore: string;
  message: string;
}> {
  constructor(args: { notBefore: string }) {
    super({
      ...args,
      message: `The sign-in message is not valid before ${args.notBefore}. Nothing was created. Sign a message that is valid now.`,
    });
  }
}

export class WrongSignerError extends TaggedError("WrongSignerError")<{
  claimed: string;
  message: string;
}> {
  constructor(args: { claimed: string }) {
    super({
      ...args,
      message: `The signature was not made by ${args.claimed}, the address the sign-in message names. Nothing was created. Sign the message with that wallet. Smart-contract wallets and passkeys can't be Signers.`,
    });
  }
}

export class SignInNonceRefusedError extends TaggedError("SignInNonceRefusedError")<{
  message: string;
}> {
  constructor() {
    super({
      message:
        "The sign-in message's nonce is unknown, already used, or expired. Nothing was created. Request a new nonce and sign a new message.",
    });
  }
}

export class NotSignedInError extends TaggedError("NotSignedInError")<{ message: string }> {
  constructor() {
    super({
      message: "The request has no valid session cookie. Sign in again.",
    });
  }
}

export type SignInMessageError =
  | MalformedSignInMessageError
  | SignInDomainMismatchError
  | SignInMessageExpiredError
  | SignInMessageNotYetValidError
  | WrongSignerError;
