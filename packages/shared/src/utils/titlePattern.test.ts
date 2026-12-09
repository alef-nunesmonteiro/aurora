import { describe, expect, it } from "vitest";

import {
  isValidTitlePattern,
  matchesTitlePattern,
  titlePatternMessage,
} from "./titlePattern";

const PATTERN = String.raw`^\[[^\]]+\] .+ · .+`;

describe("title patterns", () => {
  it("accepts titles that follow the method", () => {
    expect(
      matchesTitlePattern(
        "[Falcon] Seg 30/11 08:50 · FC-11587 Endpoint · entrega 30/11",
        PATTERN,
      ),
    ).toBe(true);
  });

  it("rejects vague titles", () => {
    expect(matchesTitlePattern("Revisar MR", PATTERN)).toBe(false);
    expect(matchesTitlePattern("[Falcon] Revisar MR", PATTERN)).toBe(false);
  });

  it("lets anything through without a pattern", () => {
    expect(matchesTitlePattern("qualquer coisa", null)).toBe(true);
  });

  it("validates the pattern itself", () => {
    expect(isValidTitlePattern(PATTERN)).toBe(true);
    expect(isValidTitlePattern("[unclosed")).toBe(false);
    expect(isValidTitlePattern("a".repeat(501))).toBe(false);
  });

  it("explains the expected format", () => {
    expect(
      titlePatternMessage({
        titlePattern: PATTERN,
        titlePatternHint: "[Projeto] Ddd DD/MM HH:MM · ID Nome · entrega DD/MM",
      }),
    ).toContain(
      "Expected: [Projeto] Ddd DD/MM HH:MM · ID Nome · entrega DD/MM",
    );
    expect(
      titlePatternMessage({ titlePattern: PATTERN, titlePatternHint: null }),
    ).toContain(`Expected: ${PATTERN}`);
  });
});
