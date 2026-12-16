import { describe, expect, it } from "vitest";

import {
  isSameProject,
  projectOfTitle,
  renameTitleProject,
  taskOfTitle,
} from "./projectTitle";

describe("project in the title", () => {
  it("reads the project from the bracket", () => {
    expect(projectOfTitle("[Falcon] Revisar MR")).toBe("Falcon");
    expect(projectOfTitle("  [ TAKT GO! ]   Protótipo")).toBe("TAKT GO!");
  });

  it("has no project without a leading bracket", () => {
    expect(projectOfTitle("Revisar MR")).toBeNull();
    expect(projectOfTitle("Revisar [Falcon] MR")).toBeNull();
    expect(projectOfTitle("[ ] Revisar")).toBeNull();
  });

  it("gives the task without the project", () => {
    expect(taskOfTitle("[Falcon]   Revisar MR")).toBe("Revisar MR");
    expect(taskOfTitle("Revisar MR")).toBe("Revisar MR");
  });

  it("compares projects without case", () => {
    expect(isSameProject("falcon", " Falcon ")).toBe(true);
    expect(isSameProject("Escola", "Escola FPFtech")).toBe(false);
  });

  it("moves a title to the renamed project", () => {
    expect(
      renameTitleProject(
        "[escola] Enviar a ementa",
        "Escola",
        "Escola FPFtech",
      ),
    ).toBe("[Escola FPFtech] Enviar a ementa");
    expect(renameTitleProject("[Falcon] Revisar", "Escola", "X")).toBe(
      "[Falcon] Revisar",
    );
    expect(renameTitleProject("Revisar", "Escola", "X")).toBe("Revisar");
  });
});
