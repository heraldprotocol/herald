import { describe, expect, it } from "vite-plus/test";
import { checkAgentLabel } from "../agent-names.ts";

describe("checkAgentLabel", () => {
  it.each(["abc", "weather", "agent001", "my-agent", "a1-b2-c3", "x".repeat(32), "0xford"])(
    "accepts %s",
    (label) => {
      const checked = checkAgentLabel(label);

      expect(checked.isOk() && checked.value).toBe(label);
    },
  );

  it.each([
    ["ab", { _tag: "AgentNameLengthError", length: 2 }],
    ["", { _tag: "AgentNameLengthError", length: 0 }],
    ["x".repeat(33), { _tag: "AgentNameLengthError", length: 33 }],
  ])("refuses %j for its length", (label, error) => {
    const checked = checkAgentLabel(label);

    expect(checked.isErr() && checked.error).toMatchObject(error);
  });

  it.each([
    ["Weather", "weather"],
    ["WEATHER", "weather"],
    ["ａｂｃ", "abc"],
  ])("refuses %s because normalizing it changes it to %s", (label, normalized) => {
    const checked = checkAgentLabel(label);

    expect(checked.isErr() && checked.error).toMatchObject({
      _tag: "AgentNameNotNormalizedError",
      normalized,
    });
  });

  it.each(["ab--cd", "xn--abc", "under_score", "space d", "x\u200dyz"])(
    "refuses %j because ENSIP-15 can't normalize it",
    (label) => {
      const checked = checkAgentLabel(label);

      expect(checked.isErr() && checked.error).toMatchObject({
        _tag: "AgentNameNotNormalizableError",
      });
    },
  );

  it.each(["a.bc", "wéather", "emoji👍"])(
    "refuses %j for a character outside a-z, 0-9 and -",
    (label) => {
      const checked = checkAgentLabel(label);

      expect(checked.isErr() && checked.error).toMatchObject({
        _tag: "AgentNameCharactersError",
      });
    },
  );

  it.each(["-abc", "abc-", "-ab-"])("refuses %s for a leading or trailing hyphen", (label) => {
    const checked = checkAgentLabel(label);

    expect(checked.isErr() && checked.error).toMatchObject({ _tag: "AgentNameHyphenError" });
  });

  it.each(["herald", "heraldprotocol", "hrld", "xhrld", "admin", "api", "pay", "support", "www"])(
    "refuses the reserved name %s",
    (label) => {
      const checked = checkAgentLabel(label);

      expect(checked.isErr() && checked.error).toMatchObject({
        _tag: "AgentNameReservedError",
        label,
      });
    },
  );

  it.each(["ens", "ethereum", "uniswap", "coinbase", "metamask", "x402"])(
    "refuses the brand name %s",
    (label) => {
      const checked = checkAgentLabel(label);

      expect(checked.isErr() && checked.error).toMatchObject({ _tag: "AgentNameReservedError" });
    },
  );

  it.each(["0xabc", "0x1234", "0xdeadbeef", "0x" + "a".repeat(30), "0xdead-beef", "0x12-34-56"])(
    "refuses %s because it looks like 0x and hex",
    (label) => {
      const checked = checkAgentLabel(label);

      expect(checked.isErr() && checked.error).toMatchObject({
        _tag: "AgentNameLooksLikeAddressError",
        label,
      });
    },
  );

  it("explains each refusal in its message", () => {
    const checked = checkAgentLabel("admin");

    expect(checked.isErr() && checked.error.message).toMatch(/admin.*reserved/);
  });
});
