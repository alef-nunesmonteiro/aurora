import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useEffect, useMemo, useRef, useState } from "react";
import { HiMagnifyingGlass, HiXMark } from "react-icons/hi2";

import { projectOfTitle } from "@kan/shared/utils";

import type { CardStatus } from "~/utils/cardStatus";
import { CardStatusDot } from "~/components/CardStatusBadge";
import { projectColour, projectLabel } from "~/utils/cardProject";
import { CARD_STATUSES, getCardStatusLabel } from "~/utils/cardStatus";
import { formatToArray } from "~/utils/helpers";
import { toAppleHue } from "~/utils/projectHue";
import { twMerge } from "~/utils/twMerge";

/** The key for cards without a `[Project]` in the title. */
export const NO_PROJECT = "-";

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

interface ProjectCard {
  title: string;
  labels: { name: string; colourCode: string | null }[];
}

/** The card's project: the [Project] in its title, or its project label. */
const projectName = (card: ProjectCard) =>
  projectOfTitle(card.title) ?? projectLabel(card)?.name ?? NO_PROJECT;

export interface BoardFilter {
  projects: string[];
  search: string;
}

/** Project and search filters, read from the URL (`project`, `q`). */
export const readBoardFilter = (
  query: Record<string, unknown>,
): BoardFilter => ({
  projects: formatToArray(query.project as string | string[] | undefined),
  search: typeof query.q === "string" ? query.q.trim() : "",
});

export const isBoardFiltered = (filter: BoardFilter) =>
  filter.projects.length > 0 || filter.search.length > 0;

/** Whether a card passes the project and search filters. */
export const matchesBoardFilter = (card: ProjectCard, filter: BoardFilter) => {
  if (filter.projects.length) {
    const project = projectName(card);
    if (!filter.projects.some((name) => fold(name) === fold(project)))
      return false;
  }
  if (filter.search && !fold(card.title).includes(fold(filter.search)))
    return false;
  return true;
};

interface Card {
  title: string;
  status: CardStatus;
  labels: { name: string; colourCode: string | null }[];
}

const chipClass =
  "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium ring-1 transition-colors";
const chipOff =
  "bg-light-50 text-light-900 ring-light-300 hover:text-light-1000 dark:bg-dark-100 dark:text-dark-900 dark:ring-dark-300 dark:hover:text-dark-1000";
const chipOn =
  "bg-light-1000 text-light-50 ring-light-1000 dark:bg-dark-1000 dark:text-dark-50 dark:ring-dark-1000";

/**
 * Above the lists: search by title, then the board's projects (from the
 * `[Project]` in each title) and the card status, as chips. Everything lives
 * in the URL, so a filtered board can be shared or reloaded.
 */
export function BoardFilterBar({
  cards,
  shown,
}: {
  /** Every card on the board, for the projects and the counts. */
  cards: Card[];
  /** How many cards pass the filters. */
  shown: number;
}) {
  const router = useRouter();
  const filter = readBoardFilter(router.query);
  const statuses = formatToArray(router.query.status);
  const [search, setSearch] = useState(filter.search);
  const timer = useRef<number>(undefined);

  // Back/forward or "Clear" change the URL: the field follows.
  useEffect(() => setSearch(filter.search), [filter.search]);

  const push = (patch: Record<string, string | string[] | undefined>) => {
    const query: Record<string, string | string[]> = {};
    for (const [key, value] of Object.entries({ ...router.query, ...patch }))
      if (value !== undefined && (!Array.isArray(value) || value.length))
        query[key] = value;
    void router.replace({ pathname: router.pathname, query }, undefined, {
      shallow: true,
      scroll: false,
    });
  };

  const projects = useMemo(() => {
    const byName = new Map<
      string,
      { name: string; count: number; hue: string | null }
    >();
    for (const card of cards) {
      const name = projectName(card);
      const key = fold(name);
      const entry = byName.get(key);
      if (entry) entry.count += 1;
      else
        byName.set(key, {
          name,
          count: 1,
          hue: toAppleHue(projectColour(card)),
        });
    }
    return [...byName.values()].sort((a, b) =>
      a.name === NO_PROJECT
        ? 1
        : b.name === NO_PROJECT
          ? -1
          : b.count - a.count || a.name.localeCompare(b.name),
    );
  }, [cards]);

  const toggle = (list: string[], value: string) =>
    list.includes(value)
      ? list.filter((item) => item !== value)
      : [...list, value];

  const active =
    filter.projects.length + statuses.length + (filter.search ? 1 : 0);

  return (
    <div
      role="search"
      aria-label={t`Filter the board`}
      className="scrollbar-none flex max-w-[calc(100vw-1.5rem)] min-w-0 items-center gap-1.5 overflow-x-auto py-0.5"
    >
      <label className="relative flex h-7 w-44 shrink-0 items-center">
        <HiMagnifyingGlass
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-light-800 dark:text-dark-800"
        />
        <input
          type="search"
          value={search}
          aria-label={t`Search cards`}
          placeholder={t`Search cards`}
          onChange={(event) => {
            const value = event.target.value;
            setSearch(value);
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(
              () => push({ q: value.trim() || undefined }),
              200,
            );
          }}
          className="h-7 w-full rounded-full border-0 bg-light-50 pr-3 pl-8 text-xs text-light-1000 ring-1 ring-light-300 placeholder:text-light-800 focus:ring-2 focus:ring-light-1000 dark:bg-dark-100 dark:text-dark-1000 dark:ring-dark-300 dark:placeholder:text-dark-800 dark:focus:ring-dark-1000"
        />
      </label>
      {projects.length > 1 && (
        <span
          role="group"
          aria-label={t`Project`}
          className="flex items-center gap-1.5"
        >
          {projects.map((project) => {
            const isOn = filter.projects.some(
              (name) => fold(name) === fold(project.name),
            );
            return (
              <button
                key={project.name}
                type="button"
                aria-pressed={isOn}
                onClick={() =>
                  push({ project: toggle(filter.projects, project.name) })
                }
                className={twMerge(chipClass, isOn ? chipOn : chipOff)}
              >
                {project.name !== NO_PROJECT && (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: project.hue ?? "#8e8e93" }}
                  />
                )}
                {project.name === NO_PROJECT ? t`No project` : project.name}
                <span className="tabular-nums opacity-60">{project.count}</span>
              </button>
            );
          })}
        </span>
      )}
      <span
        aria-hidden="true"
        className="mx-0.5 h-4 w-px bg-light-300 dark:bg-dark-300"
      />
      <span
        role="group"
        aria-label={t`Status`}
        className="flex items-center gap-1.5"
      >
        {CARD_STATUSES.map((status) => {
          const isOn = statuses.includes(status);
          return (
            <button
              key={status}
              type="button"
              aria-pressed={isOn}
              onClick={() => push({ status: toggle(statuses, status) })}
              className={twMerge(chipClass, isOn ? chipOn : chipOff)}
            >
              <CardStatusDot status={status} />
              {getCardStatusLabel(status)}
            </button>
          );
        })}
      </span>
      {active > 0 && (
        <>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              push({ project: undefined, q: undefined, status: undefined });
            }}
            className={twMerge(chipClass, chipOff, "ring-0")}
          >
            <HiXMark className="h-3.5 w-3.5" />
            {t`Clear filter`}
          </button>
          <span
            aria-live="polite"
            className="shrink-0 text-xs whitespace-nowrap text-light-900 tabular-nums dark:text-dark-900"
          >
            {t`Showing ${shown} cards`}
          </span>
        </>
      )}
    </div>
  );
}
