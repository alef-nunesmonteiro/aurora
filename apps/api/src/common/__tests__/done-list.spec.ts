import { describe, expect, it } from "vitest";

import { findDoneList } from "../done-list.js";

const list = (name: string, kind = "normal") => ({ name, kind });

describe("findDoneList", () => {
  it("prefers the list marked done", () => {
    expect(
      findDoneList([list("✅ Feito"), list("Arquivo", "done")])?.name,
    ).toBe("Arquivo");
  });

  it.each(["✅ Feito", "Feitos", "Concluído", "concluidas", "Done", "Completed"])(
    "falls back to a plain list named %s",
    (name) => {
      expect(findDoneList([list("Seg 30/11"), list(name)])?.name).toBe(name);
    },
  );

  it("leaves words that only contain the name alone", () => {
    expect(findDoneList([list("Perfeito"), list("Undone")])).toBeUndefined();
  });

  it("never picks a day or inbox list by name", () => {
    expect(findDoneList([list("Feito", "day")])).toBeUndefined();
  });
});
