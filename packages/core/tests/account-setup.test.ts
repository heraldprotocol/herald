import { getAddress, hashTypedData, isHex, keccak256, toHex } from "viem";
import type { Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vite-plus/test";
import {
  checkSetupSignatures,
  setupMessages,
  setupStepCompleted,
  setupSubmissions,
} from "../account-setup.ts";
import type { AccountSetup, SetupStep } from "../account-setup.ts";
import receipt from "./fixtures/account-setup/approve-receipt-base-sepolia.json" with { type: "json" };
import fixture from "./fixtures/account-setup/messages.json" with { type: "json" };

function hex(value: string): Hex {
  if (!isHex(value)) {
    throw new Error(`Expected hex, got ${value}`);
  }
  return value;
}

const signer = privateKeyToAccount(keccak256(toHex("signer")));

function setupAt(nonce: number, steps: Array<SetupStep> = [1, 2, 3]): AccountSetup {
  return {
    chainId: fixture.chainId,
    account: getAddress(fixture.account),
    signer: getAddress(fixture.signer),
    stablecoin: getAddress(fixture.stablecoin),
    operator: getAddress(fixture.operator),
    nonce: BigInt(nonce),
    deadline: BigInt(fixture.deadline),
    steps,
  };
}

describe("setupMessages", () => {
  it("builds the 3 messages whose digests the account computes on Base Sepolia", () => {
    const messages = setupMessages(setupAt(0));

    expect(
      messages.map(({ step, nonce, typedData }) => ({
        step,
        nonce: nonce.toString(),
        digest: hashTypedData(typedData),
      })),
    ).toEqual(fixture.messages.map(({ step, nonce, digest }) => ({ step, nonce, digest })));
  });

  it("continues an interrupted setup with the digests the account expects", () => {
    const messages = setupMessages(setupAt(1, [2, 3]));

    expect(
      messages.map(({ step, nonce, typedData }) => ({
        step,
        nonce: nonce.toString(),
        digest: hashTypedData(typedData),
      })),
    ).toEqual(
      fixture.messages.slice(1).map(({ step, nonce, digest }) => ({ step, nonce, digest })),
    );
  });

  it("numbers the remaining steps from the Signer's current nonce", () => {
    const messages = setupMessages(setupAt(4, [1, 2, 3]));

    expect(messages.map(({ step, nonce }) => [step, nonce])).toEqual([
      [1, 4n],
      [2, 5n],
      [3, 6n],
    ]);
  });
});

describe("setupSubmissions", () => {
  it("encodes the calldata and gas the Relayer submitted on the Base Sepolia fork", () => {
    const signatures = fixture.messages.map(({ signature }) => hex(signature));

    const submissions = setupSubmissions(setupAt(0), signatures);

    expect(
      submissions.map(({ step, to, gas, data }) => ({ step, to, gas: gas.toString(), data })),
    ).toEqual(
      fixture.messages.map(({ step, gas, calldata }) => ({
        step,
        to: getAddress(fixture.account),
        gas,
        data: calldata,
      })),
    );
  });
});

describe("checkSetupSignatures", () => {
  it("accepts the Signer's typed-data signatures", async () => {
    const messages = setupMessages(setupAt(0));
    const signatures = await Promise.all(
      messages.map(({ typedData }) => signer.signTypedData(typedData)),
    );

    const checked = await checkSetupSignatures(setupAt(0), signatures);

    expect(checked.isOk()).toBe(true);
  });

  it("refuses a signature from another wallet and names the step", async () => {
    const stranger = privateKeyToAccount(keccak256(toHex("stranger")));
    const messages = setupMessages(setupAt(0));
    const signatures = await Promise.all(
      messages.map(({ typedData }, index) =>
        (index === 1 ? stranger : signer).signTypedData(typedData),
      ),
    );

    const checked = await checkSetupSignatures(setupAt(0), signatures);

    expect(checked.isErr() && checked.error).toMatchObject({
      _tag: "WrongSetupSignerError",
      step: 2,
    });
  });

  it("refuses the wrong number of signatures", async () => {
    const checked = await checkSetupSignatures(setupAt(0), [hex(fixture.messages[0].signature)]);

    expect(checked.isErr() && checked.error).toMatchObject({
      _tag: "SetupSignatureCountError",
      expected: 3,
      received: 1,
    });
  });
});

describe("setupStepCompleted", () => {
  const logs = receipt.logs.map((log) => ({
    address: getAddress(log.address),
    data: hex(log.data),
    topics: log.topics.map(hex),
  }));

  it("sees the completed inner call in the live Base Sepolia approve receipt", () => {
    expect(setupStepCompleted(logs, getAddress(receipt.account))).toBe(true);
  });

  it("finds no outcome for an account that isn't in the receipt", () => {
    expect(setupStepCompleted(logs, getAddress(fixture.account))).toBe(false);
  });
});
