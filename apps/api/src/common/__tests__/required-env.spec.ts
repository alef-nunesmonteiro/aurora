import { describe, expect, it } from "vitest";

import { findMissingEnv } from "../required-env.js";

describe("findMissingEnv", () => {
  it("names the base URL and the auth secret when the .env wasn't read", () => {
    expect(findMissingEnv({})).toEqual([
      "NEXT_PUBLIC_BASE_URL (or BETTER_AUTH_URL)",
      "BETTER_AUTH_SECRET",
    ]);
  });

  it("accepts either base URL setting", () => {
    expect(
      findMissingEnv({
        NEXT_PUBLIC_BASE_URL: "http://localhost:3000",
        BETTER_AUTH_SECRET: "s",
      }),
    ).toEqual([]);
    expect(
      findMissingEnv({
        BETTER_AUTH_URL: "https://kan.example",
        BETTER_AUTH_SECRET: "s",
      }),
    ).toEqual([]);
  });
});
