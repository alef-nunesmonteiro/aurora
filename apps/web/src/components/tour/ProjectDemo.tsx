import { t } from "@lingui/core/macro";
import { useEffect, useState } from "react";
import { HiMiniChevronDown, HiOutlineFolder } from "react-icons/hi2";

const PROJECTS = [
  { name: "Falcon", hue: "#0a84ff" },
  { name: "Escola", hue: "#30d158" },
  { name: "Pessoal", hue: "#ff375f" },
];

/** Where the little film is: "[" typed, list open, Falcon picked, name typed. */
type Frame = "empty" | "bracket" | "list" | "picked" | "done";

/**
 * The tour's step on projects plays it out: "[" opens the list, Falcon goes
 * in front of the name in its color, then the name is typed. With reduced
 * motion it shows the end.
 */
export function ProjectDemo() {
  const task = t`Review the login MR`;
  const [frame, setFrame] = useState<Frame>("empty");
  const [letters, setLetters] = useState(0);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setFrame("done");
      setLetters(task.length);
      return;
    }
    setFrame("empty");
    setLetters(0);
    const timers: number[] = [];
    const at = (ms: number, run: () => void) =>
      timers.push(window.setTimeout(run, ms));
    at(600, () => setFrame("bracket"));
    at(1200, () => setFrame("list"));
    at(2000, () => setFrame("picked"));
    for (let i = 1; i <= task.length; i++)
      at(2400 + i * 60, () => setLetters(i));
    at(2400 + task.length * 60 + 300, () => setFrame("done"));
    at(2400 + task.length * 60 + 3500, () => setRound((n) => n + 1));
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [round, task.length]);

  const picked = frame === "picked" || frame === "done";
  const listOpen = frame === "bracket" || frame === "list";

  return (
    <div
      aria-hidden="true"
      className="relative mt-3 h-[116px] rounded-xl bg-white/5 p-3 text-[13px]"
    >
      <div className="flex items-center gap-2">
        {picked ? (
          <span
            className="flex h-[22px] items-center gap-1.5 rounded-full px-2 text-[12px] font-semibold text-white"
            style={{ backgroundColor: PROJECTS[0]?.hue }}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-white/90" />
            Falcon
          </span>
        ) : (
          <span className="flex h-[22px] items-center gap-1 rounded-full px-2 text-[12px] font-semibold text-dark-900 outline-[1.5px] -outline-offset-[1.5px] outline-dark-700 outline-dashed">
            <HiOutlineFolder className="h-3 w-3" />
            {t`Project`}
            <HiMiniChevronDown className="h-3 w-3 opacity-70" />
          </span>
        )}
        <span className="font-medium whitespace-pre text-dark-1000">
          {listOpen ? "[" : picked ? task.slice(0, letters) : ""}
          <span className="ml-px inline-block h-3.5 w-[1.5px] animate-pulse bg-blue-500 align-[-2px]" />
        </span>
      </div>
      {listOpen && (
        <div className="absolute top-10 left-3 w-40 rounded-lg bg-dark-200 p-1 ring-1 shadow-float ring-white/10">
          {PROJECTS.map((project, i) => (
            <div
              key={project.name}
              className={`flex items-center gap-2 rounded-md px-2 py-1 text-[12px] ${
                frame === "list" && i === 0 ? "bg-white/10" : ""
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: project.hue }}
              />
              {project.name}
            </div>
          ))}
        </div>
      )}
      {frame === "done" && (
        <div className="absolute right-3 bottom-3 left-3 flex items-center gap-2 rounded-lg bg-dark-200 px-2.5 py-1.5 ring-1 ring-white/10">
          <span
            className="rounded-full px-1.5 text-[11px] font-semibold text-white"
            style={{ backgroundColor: PROJECTS[0]?.hue }}
          >
            Falcon
          </span>
          <span className="truncate text-[12px] text-dark-1000">{task}</span>
        </div>
      )}
    </div>
  );
}
