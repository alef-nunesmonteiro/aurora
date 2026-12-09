import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The settings file goes to a throwaway home, never the user's.
const home = mkdtempSync(join(tmpdir(), "aurora-settings-"));
vi.mock("node:os", async (original) => ({
  ...(await original<typeof import("node:os")>()),
  homedir: () => home,
}));

let auth: typeof import("../claude-auth.js");
beforeAll(async () => {
  auth = await import("../claude-auth.js");
});
afterAll(() => vi.restoreAllMocks());

describe("assistant guardrails and skills", () => {
  it("keeps the limits inside their ranges", () => {
    auth.writeSettings({ maxSteps: 99, dailyChanges: 0 });
    const settings = auth.readSettings();
    expect(settings.maxSteps).toBe(10);
    expect(settings.dailyChanges).toBe(1);
  });

  it("counts today's changes and starts over the next day", () => {
    auth.addChanges("2026-12-08", 2);
    auth.addChanges("2026-12-08", 3);
    expect(auth.changesToday("2026-12-08")).toBe(5);
    expect(auth.changesToday("2026-12-09")).toBe(0);
  });

  it("finds a skill by its phrase, whatever the case", () => {
    auth.writeSettings({
      skills: [{ trigger: "Fechar o dia", steps: ["Ler o que ficou aberto"] }],
    });
    expect(auth.skillsFor("bora fechar o dia")).toHaveLength(1);
    expect(auth.skillsFor("abrir o dia")).toHaveLength(0);
  });

  it("drops skills without a phrase or steps", () => {
    auth.writeSettings({
      skills: [
        { trigger: " ", steps: ["x"] },
        { trigger: "y", steps: [] },
      ],
    });
    expect(auth.readSettings().skills).toEqual([]);
  });
});
