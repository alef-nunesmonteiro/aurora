import { describe, expect, it } from "vitest";

import { duplicateGroups, taskKey } from "../assistant.tools.js";

describe("taskKey", () => {
  it("keeps only the task: no project, weekday, date, time or 'hoje'", () => {
    expect(
      taskKey(
        "[Escola] Ter 08/12 13:15–16:45 · Montar a próxima aula de Copilot (esqueleto + slides) · hoje",
      ),
    ).toBe("montar a proxima aula de copilot esqueleto slides");
  });
});

describe("duplicateGroups", () => {
  it("groups the same task planned on different days", () => {
    const groups = duplicateGroups([
      { title: "[Pessoal] Treino (remarcado, 2 dias sem treinar) · 03/12" },
      {
        title:
          "[Pessoal] Sex 04/12 07:00–08:00 · Treino (remarcado, 2 dias sem treinar)",
      },
      { title: "[Casa] Lavar a louça · hoje" },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toHaveLength(2);
  });

  it("groups near matches that share most words", () => {
    const groups = duplicateGroups([
      { title: "Montar a próxima aula de Claude (Marketing e Comercial)" },
      { title: "Montar próxima aula de Claude Marketing Comercial · hoje" },
    ]);
    expect(groups).toHaveLength(1);
  });

  it("leaves different tasks apart", () => {
    expect(
      duplicateGroups([
        { title: "Montar a próxima aula de Copilot" },
        { title: "Montar a próxima aula de Claude" },
        { title: "Lavar a louça" },
      ]),
    ).toHaveLength(0);
  });
});
