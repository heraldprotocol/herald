import { Result } from "better-result";
import { getAddress, isAddress, verifyMessage } from "viem";
import type { Address, Hex } from "viem";
import { parseSiweMessage } from "viem/siwe";
import {
  MalformedSignInMessageError,
  SignInDomainMismatchError,
  SignInMessageExpiredError,
  SignInMessageNotYetValidError,
  WrongSignerError,
} from "./errors.ts";
import type { SignInMessageError } from "./errors.ts";

export type CheckedSignIn = { signer: Address; nonce: string };

export async function checkSignInMessage(args: {
  message: string;
  signature: Hex;
  domain: string;
  now: Date;
}): Promise<Result<CheckedSignIn, SignInMessageError>> {
  const fields = parseSiweMessage(args.message);
  const { address, domain, nonce, expirationTime, notBefore } = fields;
  if (fields.version !== "1" || !fields.uri || fields.chainId === undefined) {
    return Result.err(
      new MalformedSignInMessageError({ reason: "it lacks a version 1, URI or chain ID" }),
    );
  }
  if (!address || !isAddress(address, { strict: true })) {
    return Result.err(
      new MalformedSignInMessageError({ reason: "it lacks a checksummed address" }),
    );
  }
  if (!nonce) {
    return Result.err(new MalformedSignInMessageError({ reason: "it lacks a nonce" }));
  }
  if (!expirationTime) {
    return Result.err(new MalformedSignInMessageError({ reason: "it lacks an expiration time" }));
  }
  if (domain !== args.domain) {
    return Result.err(
      new SignInDomainMismatchError({ expected: args.domain, received: domain ?? "no domain" }),
    );
  }
  if (expirationTime.getTime() <= args.now.getTime()) {
    return Result.err(new SignInMessageExpiredError({ expiredAt: expirationTime.toISOString() }));
  }
  if (notBefore && notBefore.getTime() > args.now.getTime()) {
    return Result.err(new SignInMessageNotYetValidError({ notBefore: notBefore.toISOString() }));
  }
  const signedByAddress = await Result.tryPromise(() =>
    verifyMessage({ address, message: args.message, signature: args.signature }),
  );
  if (signedByAddress.isErr() || !signedByAddress.value) {
    return Result.err(new WrongSignerError({ claimed: address }));
  }
  return Result.ok({ signer: getAddress(address), nonce });
}
