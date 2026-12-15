import { ServiceUnavailableException } from "@nestjs/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { assertModelOnline, checkModel } from "../assistant.model.js";

// The tests never run Anthropic's CLI: no sign-in, default settings.
vi.mock("../claude-auth.js", () => ({
  CLAUDE_MODELS: {
    haiku: "claude-haiku-5-5",
    sonnet: "claude-sonnet-5-5",
    opus: "claude-opus-5-5",
  },
  claudeAccessToken: vi.fn(),
  claudeLoginState: vi.fn(() => ({ login: "idle", problem: null })),
  isSignedIn: vi.fn(() => Promise.resolve(false)),
  readSettings: vi.fn(() => ({
    model: "haiku",
    localOnly: false,
    cloud: null,
    ollamaModel: "",
  })),
}));
vi.mock("../key-vault.js", () => ({
  hasKey: vi.fn(() => false),
  getKey: vi.fn(async () => null),
  cachedKey: vi.fn(() => null),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("assistant model check", () => {
  it("reports offline when Ollama can't be reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("fetch failed")),
    );
    await expect(checkModel()).resolves.toEqual({
      online: false,
      reason: "offline",
    });
  });

  it("throws a 503 with model_offline when Ollama is off", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("fetch failed")),
    );
    const error = await assertModelOnline().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getResponse()).toMatchObject({
      statusCode: 503,
      code: "model_offline",
    });
  });

  it("says the model is missing when Ollama runs without it", async () => {
    vi.stubEnv("ASSISTANT_MODEL", "qwen3:4b");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ models: [{ name: "llama3:8b" }] })),
        ),
    );
    const error = await assertModelOnline().catch((e: unknown) => e);
    expect((error as ServiceUnavailableException).getResponse()).toMatchObject({
      code: "model_missing",
    });
  });

  it("is online when the model is pulled", async () => {
    vi.stubEnv("ASSISTANT_MODEL", "qwen3:4b");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ models: [{ name: "qwen3:4b" }] })),
        ),
    );
    await expect(assertModelOnline()).resolves.toMatchObject({ online: true });
  });
});

describe("assistant provider", () => {
  it("names Claude models for people", async () => {
    const { claudeLabel } = await import("../assistant.model.js");
    expect(claudeLabel("claude-haiku-5-5")).toBe("Claude Haiku 5.5");
    expect(claudeLabel("claude-sonnet-5-5")).toBe("Claude Sonnet 5.5");
  });

  it("prefers Claude with a key, and Ollama when asked to stay local", async () => {
    const { getPreferredProvider } = await import("../assistant.model.js");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await getPreferredProvider()).toBe("ollama");
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    expect(await getPreferredProvider()).toBe("anthropic");
    vi.stubEnv("ASSISTANT_PROVIDER", "ollama");
    expect(await getPreferredProvider()).toBe("ollama");
  });

  it("prefers Claude when signed in, unless the user picked the local model", async () => {
    const auth = await import("../claude-auth.js");
    const { getPreferredProvider } = await import("../assistant.model.js");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.mocked(auth.isSignedIn).mockResolvedValueOnce(true);
    expect(await getPreferredProvider()).toBe("anthropic");
    const localOnly = {
      model: "haiku" as const,
      localOnly: true,
      maxSteps: 5,
      dailyChanges: 30,
      skills: [],
      changes: { date: "", count: 0 },
      cloud: null,
      ollamaModel: "",
      openaiModel: "gpt-5-mini",
      geminiModel: "gemini-2.5-flash",
    };
    // Read twice: the cloud pick, then "local only".
    vi.mocked(auth.readSettings)
      .mockReturnValueOnce(localOnly)
      .mockReturnValueOnce(localOnly);
    expect(await getPreferredProvider()).toBe("ollama");
  });

  it("uses the user's own OpenAI key when picked", async () => {
    const auth = await import("../claude-auth.js");
    const vault = await import("../key-vault.js");
    const { getPreferredProvider } = await import("../assistant.model.js");
    vi.mocked(auth.readSettings).mockReturnValueOnce({
      ...auth.readSettings(),
      cloud: "openai",
    });
    vi.mocked(vault.hasKey).mockReturnValueOnce(true);
    expect(await getPreferredProvider()).toBe("openai");
  });

  it("falls back to Ollama when Anthropic can't be reached", async () => {
    const { resolveActiveModel } = await import("../assistant.model.js");
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    vi.stubEnv("ASSISTANT_PROVIDER", "");
    vi.stubEnv("ASSISTANT_MODEL", "qwen3.5:2b");
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.startsWith("https://api.anthropic.com")
          ? Promise.reject(new TypeError("fetch failed"))
          : Promise.resolve(
              new Response(
                JSON.stringify({ models: [{ name: "qwen3.5:2b" }] }),
              ),
            ),
      ),
    );
    await expect(resolveActiveModel()).resolves.toMatchObject({
      provider: "ollama",
      name: "qwen3.5:2b",
      local: true,
      online: true,
    });
  });

  it("answers with Claude when it's reachable", async () => {
    const { resolveActiveModel } = await import("../assistant.model.js");
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    vi.stubEnv("ASSISTANT_PROVIDER", "");
    vi.stubEnv("ASSISTANT_CLAUDE_MODEL", "");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null)));
    await expect(resolveActiveModel()).resolves.toMatchObject({
      provider: "anthropic",
      name: "Claude Haiku 5.5",
      local: false,
    });
  });
});
