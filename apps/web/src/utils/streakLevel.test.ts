import { describe, expect, it } from "vitest";

import { logoIconHref, logoLevelOf } from "./streakLevel";

describe("logoLevelOf", () => {
  it("changes the look at 10, 20, 50 and 100 days", () => {
    expect(logoLevelOf(0)).toBe(0);
    expect(logoLevelOf(9)).toBe(0);
    expect(logoLevelOf(10)).toBe(1);
    expect(logoLevelOf(19)).toBe(1);
    expect(logoLevelOf(20)).toBe(2);
    expect(logoLevelOf(49)).toBe(2);
    expect(logoLevelOf(50)).toBe(3);
    expect(logoLevelOf(99)).toBe(3);
    expect(logoLevelOf(100)).toBe(4);
    expect(logoLevelOf(365)).toBe(4);
  });
});

describe("logoIconHref", () => {
  it("keeps the plain icon at the first level", () => {
    expect(logoIconHref(0)).toBe("/icon.svg");
    expect(logoIconHref(3)).toBe("/icon-level-3.svg");
  });
});
