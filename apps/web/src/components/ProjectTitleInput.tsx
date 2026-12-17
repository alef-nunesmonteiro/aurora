import type { KeyboardEvent, RefObject } from "react";
import { t } from "@lingui/core/macro";
import { useRef, useState } from "react";
import {
  HiMiniChevronDown,
  HiMiniExclamationCircle,
  HiMiniInformationCircle,
  HiOutlineFolder,
} from "react-icons/hi2";

import { isSameProject, projectOfTitle } from "@kan/shared/utils";

import { toAppleHue } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";
import {
  ProjectSuggestions,
  useProjectSuggestions,
} from "./ProjectSuggestions";

interface Project {
  publicId: string;
  name: string;
  colourCode?: string | null;
}

/** "[Falcon] Revisar MR" → "Revisar MR"; keeps the spaces being typed. */
const taskPart = (title: string) => title.replace(/^\s*\[[^\]]+\]\s?/u, "");

/**
 * A card title whose `[Project]` shows as a button in front of the name.
 * Empty, the button is dashed and the line below says what to do; the
 * button and a "[" typed at the start open the same list of projects.
 * Backspace at the start of the name takes the project off. The value is
 * still the whole title, "[Falcon] Revisar MR".
 */
export function ProjectTitleInput({
  value,
  onChange,
  projects,
  onKeyDown,
  error,
  size = "md",
  inputRef,
  id,
  placeholder,
  disabled,
  className,
  inputClassName,
  ariaDescribedBy,
}: {
  value: string;
  onChange: (title: string) => void;
  projects: Project[];
  /** Runs for the keys the field doesn't use itself. */
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  /** Shown in red under the field, in place of the hint. */
  error?: string | null;
  size?: "md" | "sm";
  inputRef?: RefObject<HTMLInputElement | null>;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  ariaDescribedBy?: string;
}) {
  const fallbackRef = useRef<HTMLInputElement | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const ownRef = inputRef ?? fallbackRef;
  const [picking, setPicking] = useState(false);
  const project = projectOfTitle(value);
  const task = project ? taskPart(value) : value;
  const saved = project
    ? projects.find((item) => isSameProject(item.name, project))
    : undefined;
  const hue = saved ? toAppleHue(saved.colourCode) : null;

  const focus = () => ownRef.current?.focus({ preventScroll: true });
  const suggestions = useProjectSuggestions(
    project ? "" : value,
    projects,
    (prefix) => {
      // From the button the name stays; from "[" the typed bracket goes.
      onChange(prefix + (picking ? task : ""));
      setPicking(false);
      focus();
    },
    picking,
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (suggestions.onKeyDown(event)) return;
    if (picking && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setPicking(false);
      return;
    }
    const input = event.currentTarget;
    if (
      event.key === "Backspace" &&
      project &&
      input.selectionStart === 0 &&
      input.selectionEnd === 0
    ) {
      event.preventDefault();
      onChange(task);
      return;
    }
    onKeyDown?.(event);
  };

  const small = size === "sm";
  const hintId = id ? `${id}-project-hint` : undefined;

  return (
    <div
      ref={boxRef}
      className={twMerge("relative", className)}
      onBlur={(event) => {
        // Leaving the "new project" field for outside closes the list.
        if (
          (event.target as HTMLElement).dataset.projectField !== undefined &&
          !boxRef.current?.contains(event.relatedTarget)
        )
          setPicking(false);
      }}
      onKeyDown={(event) => {
        if (
          picking &&
          event.key === "Escape" &&
          (event.target as HTMLElement).dataset.projectField !== undefined
        ) {
          event.preventDefault();
          event.stopPropagation();
          setPicking(false);
          focus();
        }
      }}
    >
      <div
        className={twMerge("flex items-center", small ? "gap-1.5" : "gap-2")}
      >
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={suggestions.open}
          aria-label={
            project ? t`Project: ${project}. Change` : t`Choose the project`
          }
          // Keeps the focus in the name while the list opens.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setPicking((open) => !open);
            focus();
          }}
          style={project ? { backgroundColor: hue ?? "#8e8e93" } : undefined}
          className={twMerge(
            "flex shrink-0 items-center gap-1.5 rounded-full font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none",
            small ? "h-5 px-2 text-[11px]" : "h-[26px] px-2.5 text-[13px]",
            project
              ? "text-white"
              : "text-light-900 outline-[1.5px] -outline-offset-[1.5px] outline-light-700 outline-dashed hover:text-light-1000 hover:outline-light-900 dark:text-dark-900 dark:outline-dark-700 dark:hover:text-dark-1000 dark:hover:outline-dark-900",
            !project &&
              error &&
              "text-red-500 outline-red-500 dark:outline-red-500",
          )}
        >
          {project ? (
            <>
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-white/90"
              />
              <span className="max-w-[10rem] truncate">{project}</span>
            </>
          ) : (
            <>
              <HiOutlineFolder
                aria-hidden="true"
                className={small ? "h-3 w-3" : "h-3.5 w-3.5"}
              />
              {t`Project`}
              <HiMiniChevronDown
                aria-hidden="true"
                className="h-3 w-3 opacity-70"
              />
            </>
          )}
        </button>
        <input
          ref={ownRef}
          id={id}
          value={task}
          disabled={disabled}
          placeholder={placeholder}
          aria-invalid={!!error || undefined}
          aria-describedby={
            [hintId, ariaDescribedBy].filter(Boolean).join(" ") || undefined
          }
          autoComplete="off"
          onChange={(event) => {
            const next = event.target.value;
            onChange(project ? `[${project}] ${next}` : next);
          }}
          onKeyDown={handleKeyDown}
          // Into the "new project" field the list stays open.
          onBlur={(event) => {
            if (!boxRef.current?.contains(event.relatedTarget))
              setPicking(false);
          }}
          className={twMerge(
            "w-full min-w-0 border-0 bg-transparent p-0 outline-none focus:ring-0",
            inputClassName,
          )}
        />
      </div>
      <ProjectSuggestions
        suggestions={suggestions}
        className={twMerge(
          "absolute left-0 z-50 w-60",
          small ? "top-6" : "top-8",
        )}
      />
      {error ? (
        <p
          id={hintId}
          role="alert"
          className="mt-1.5 flex items-center gap-1 text-[11px] leading-4 text-red-500"
        >
          <HiMiniExclamationCircle
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0"
          />
          {error}
        </p>
      ) : (
        !project && (
          <p
            id={hintId}
            className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px] leading-4 text-light-900 dark:text-dark-900"
          >
            <HiMiniInformationCircle
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0"
            />
            {t`Every card has a project. Click Project or type`}
            <kbd className="rounded bg-light-200 px-1 font-mono text-[11px] font-semibold text-light-1000 dark:bg-dark-300 dark:text-dark-1000">
              [
            </kbd>
          </p>
        )
      )}
    </div>
  );
}
