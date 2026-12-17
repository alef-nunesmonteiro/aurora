import type { KeyboardEvent } from "react";
import { t } from "@lingui/core/macro";
import { useState } from "react";
import { HiMiniPlus } from "react-icons/hi2";

import { isSameProject } from "@kan/shared/utils";

import { toAppleHue } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";

interface Project {
  publicId: string;
  name: string;
  colourCode?: string | null;
}

interface Suggestion {
  name: string;
  colourCode: string | null;
  isNew: boolean;
}

/** "[Fal" is a project being typed: what's after the bracket, so far. */
const typedProject = (value: string) => /^\s*\[([^\]]*)$/.exec(value)?.[1];

/**
 * Typing "[" at the start of a card title lists the board's projects; picking
 * one writes "[Project] " and leaves the cursor after it. A name that isn't a
 * project yet is offered as a new one: the card's title creates it.
 */
export function useProjectSuggestions(
  value: string,
  projects: Project[],
  apply: (title: string) => void,
  /** Opens the whole list without a "[" typed (the project button). */
  forced = false,
) {
  const [active, setActive] = useState(0);
  const typed = typedProject(value);
  const query = typed ?? (forced ? "" : undefined);
  const open = query !== undefined;
  const needle = query?.trim().toLowerCase() ?? "";

  const items: Suggestion[] = open
    ? projects
        .filter((project) => project.name.toLowerCase().includes(needle))
        .map((project) => ({
          name: project.name,
          colourCode: project.colourCode ?? null,
          isNew: false,
        }))
    : [];
  if (
    open &&
    needle &&
    !projects.some((project) => isSameProject(project.name, needle))
  )
    items.push({ name: query.trim(), colourCode: null, isNew: true });

  const current = Math.min(active, Math.max(items.length - 1, 0));
  const pick = (item: Suggestion) => {
    setActive(0);
    apply(`[${item.name}] `);
  };

  /** Handles the key when the list is open; true means it was used. */
  const onKeyDown = (event: KeyboardEvent) => {
    if (!open || !items.length) return false;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + items.length) % items.length);
      return true;
    }
    if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      const item = items[current];
      if (item) pick(item);
      return true;
    }
    return false;
  };

  /** A new project by name, from the field at the end of the list. */
  const create = (name: string) =>
    pick({ name: name.trim(), colourCode: null, isNew: true });

  return {
    // From the button the list opens even with no project yet: it has the
    // field to create the first one.
    open: open && (items.length > 0 || (forced && !typed)),
    forced: forced && typed === undefined,
    items,
    current,
    pick,
    create,
    onKeyDown,
  };
}

export function ProjectSuggestions({
  suggestions,
  className,
}: {
  suggestions: ReturnType<typeof useProjectSuggestions>;
  className?: string;
}) {
  if (!suggestions.open) return null;
  return (
    <div
      role="listbox"
      aria-label={t`Projects`}
      className={twMerge(
        "flex flex-col gap-0.5 rounded-lg bg-surface-raised p-1 ring-1 shadow-card ring-separator ring-inset",
        className,
      )}
    >
      {suggestions.items.map((item, index) => {
        const hue = toAppleHue(item.colourCode);
        return (
          <button
            key={item.isNew ? `new:${item.name}` : item.name}
            type="button"
            role="option"
            aria-selected={index === suggestions.current}
            // Keeps the focus in the title while the list is clicked.
            onMouseDown={(event) => {
              event.preventDefault();
              suggestions.pick(item);
            }}
            className={twMerge(
              "flex items-center gap-2 rounded-md px-2 py-1 text-left text-xs text-fg hover:bg-light-200 dark:hover:bg-dark-300",
              index === suggestions.current && "bg-light-200 dark:bg-dark-300",
              item.isNew && "text-blue-500",
            )}
          >
            {item.isNew ? (
              <HiMiniPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: hue ?? "#8e8e93" }}
              />
            )}
            <span className="truncate">
              {item.isNew ? t`New project: ${item.name}` : item.name}
            </span>
          </button>
        );
      })}
      {suggestions.forced && (
        <NewProjectField
          autoFocus={suggestions.items.length === 0}
          onCreate={suggestions.create}
        />
      )}
    </div>
  );
}

/** The end of the project list: type a name, Enter creates it. */
function NewProjectField({
  autoFocus,
  onCreate,
}: {
  autoFocus: boolean;
  onCreate: (name: string) => void;
}) {
  const [name, setName] = useState("");
  return (
    <label className="flex items-center gap-2 rounded-md px-2 py-1 text-xs text-blue-500 focus-within:bg-light-200 dark:focus-within:bg-dark-300">
      <HiMiniPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <input
        data-project-field
        autoFocus={autoFocus}
        value={name}
        maxLength={60}
        aria-label={t`New project`}
        placeholder={t`New project: type the name`}
        onChange={(event) => setName(event.target.value.replace(/[[\]]/g, ""))}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.stopPropagation();
            if (name.trim()) onCreate(name);
          }
        }}
        className="w-full min-w-0 border-0 bg-transparent p-0 text-xs text-fg outline-none placeholder:text-blue-500/80 focus:ring-0"
      />
    </label>
  );
}
