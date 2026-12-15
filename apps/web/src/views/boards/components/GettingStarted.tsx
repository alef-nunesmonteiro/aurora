import type { ReactNode } from "react";
import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useState } from "react";
import {
  HiArrowRight,
  HiOutlineArrowDownTray,
  HiOutlineSparkles,
  HiOutlineViewColumns,
} from "react-icons/hi2";

import {
  configureBoardWeek,
  createBoard,
  getBoardWeek,
  rolloverBoardWeek,
} from "@kan/api-client/hooks";

import Button from "~/components/Button";
import { useWorkspaceNav } from "~/components/workspaceNav";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { twMerge } from "~/utils/twMerge";

type Path = "create" | "import" | "claude";

/** Monday to Sunday, as the day lists are named until the week sets dates. */
const WEEKDAYS = () => [
  t`Monday`,
  t`Tuesday`,
  t`Wednesday`,
  t`Thursday`,
  t`Friday`,
  t`Saturday`,
  t`Sunday`,
];

function PathCard({
  icon,
  tint,
  tag,
  title,
  text,
  action,
  selected,
  onClick,
}: {
  icon: ReactNode;
  tint: string;
  tag?: string;
  title: string;
  text: string;
  action: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={twMerge(
        "flex flex-col gap-2.5 rounded-panel bg-light-50 p-4 text-left ring-1 ring-light-300 transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:ring-light-500 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none motion-reduce:transition-none dark:bg-dark-100 dark:ring-dark-300 dark:hover:ring-dark-500",
        selected && "ring-2 ring-blue-500 dark:ring-blue-500",
      )}
    >
      <span
        aria-hidden="true"
        className={twMerge(
          "grid h-10 w-10 place-items-center rounded-[11px]",
          tint,
        )}
      >
        {icon}
      </span>
      {tag && (
        <span className="text-[11px] font-semibold text-green-600 dark:text-green-400">
          {tag}
        </span>
      )}
      <span className="text-[15px] font-semibold text-neutral-900 dark:text-dark-1000">
        {title}
      </span>
      <span className="text-[13px] text-light-900 dark:text-dark-900">
        {text}
      </span>
      <span className="mt-auto inline-flex items-center gap-1.5 text-[13px] font-semibold text-neutral-900 dark:text-dark-1000">
        {action}
        <HiArrowRight className="h-3.5 w-3.5" />
      </span>
    </button>
  );
}

/**
 * The boards page for someone with no board yet: three ways to start. A
 * first board ready for the day (Backlog, a list per weekday, Done, with the
 * week turned on), bringing boards from Trello, or letting Claude build it
 * over MCP. Skipping leads to the plain, empty boards list.
 */
export function GettingStarted({
  userName,
  workspacePublicId,
  canCreate,
  onSkip,
}: {
  userName: string;
  workspacePublicId: string;
  canCreate: boolean;
  onSkip: () => void;
}) {
  const router = useRouter();
  const nav = useWorkspaceNav();
  const { openModal } = useModal();
  const { showPopup } = usePopup();
  const boardCache = useBoardCache();
  const [path, setPath] = useState<Path | null>(null);
  const [creating, setCreating] = useState(false);

  const createFirstBoard = async () => {
    setCreating(true);
    try {
      const weekdays = WEEKDAYS();
      const { data: board } = await createBoard(workspacePublicId, {
        name: t`My week`,
        lists: [t`Backlog`, ...weekdays, t`Done`],
        labels: [],
        type: "regular",
      });
      // The lists become the week: Backlog, one per weekday, Done; the
      // rollover then names the days with their dates.
      const { data: week } = await getBoardWeek(board.publicId);
      const byName = (name: string) =>
        week.lists.find((list) => list.name === name)?.publicId;
      const lists = [
        { name: t`Backlog`, kind: "backlog" as const },
        ...weekdays.map((name, index) => ({
          name,
          kind: "day" as const,
          weekday: index + 1,
        })),
        { name: t`Done`, kind: "done" as const },
      ].flatMap(({ name, ...rest }) => {
        const listPublicId = byName(name);
        return listPublicId ? [{ listPublicId, ...rest }] : [];
      });
      await configureBoardWeek(board.publicId, {
        weekMode: true,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        lists,
      });
      await rolloverBoardWeek(board.publicId);
      await boardCache.refetchLists();
      void router.push(`/boards/${board.publicId}`);
    } catch {
      setCreating(false);
      showPopup({
        header: t`The board wasn't created`,
        message: t`Something went wrong. Try again, or create a blank board.`,
        icon: "error",
      });
    }
  };

  const steps = (
    <ol className="mt-2 flex [scrollbar-width:thin] gap-2 overflow-x-auto pb-1">
      {[
        { name: t`Backlog`, hint: t`ideas and tasks with no day` },
        { name: WEEKDAYS()[0] ?? "", hint: t`one per day of the week` },
        { name: WEEKDAYS()[1] ?? "", hint: "" },
        { name: "…", hint: "" },
        { name: t`Done`, hint: t`what you delivered` },
      ].map((list) => (
        <li
          key={list.name}
          className="flex-none rounded-lg bg-light-200 px-3 py-2 text-[12.5px] text-neutral-900 dark:bg-dark-200 dark:text-dark-1000"
        >
          {list.name}
          {list.hint && (
            <small className="block text-[11px] text-light-800 dark:text-dark-800">
              {list.hint}
            </small>
          )}
        </li>
      ))}
    </ol>
  );

  return (
    <section
      aria-labelledby="start-title"
      className="mx-auto w-full max-w-[880px] px-1 py-6 md:py-10"
    >
      <h1
        id="start-title"
        className="text-[clamp(24px,3.5vw,34px)] leading-tight font-bold tracking-tight text-neutral-900 dark:text-dark-1000"
      >
        {userName
          ? t`Hi, ${userName}. Let's set up your board.`
          : t`Let's set up your board.`}
      </h1>
      <p className="mt-2 mb-6 max-w-[560px] text-[15px] text-light-900 dark:text-dark-900">
        {t`A board keeps your tasks and shows what to do each day. Pick how to start; you can change everything later.`}
      </p>

      <div className="grid gap-3 md:grid-cols-3">
        <PathCard
          icon={<HiOutlineViewColumns className="h-5 w-5" />}
          tint="bg-blue-500/15 text-blue-600 dark:text-blue-300"
          tag={t`Recommended`}
          title={t`Create my first board`}
          text={t`Ready for the day: a list for ideas, one for each day of the week and one for what's done.`}
          action={t`Create`}
          selected={path === "create"}
          onClick={() => setPath("create")}
        />
        <PathCard
          icon={<HiOutlineArrowDownTray className="h-5 w-5" />}
          tint="bg-green-500/15 text-green-600 dark:text-green-400"
          title={t`Bring it from Trello`}
          text={t`Already have tasks in Trello? Bring the boards with their cards, labels and checklists.`}
          action={t`Import`}
          selected={path === "import"}
          onClick={() => setPath("import")}
        />
        <PathCard
          icon={<HiOutlineSparkles className="h-5 w-5" />}
          tint="bg-[#d97757]/15 text-[#c2654a] dark:text-[#e8957a]"
          title={t`Let Claude build it`}
          text={t`Use Claude? Connect Aurora to it and ask in your own words: it creates the board and the cards for you.`}
          action={t`Connect`}
          selected={path === "claude"}
          onClick={() => setPath("claude")}
        />
      </div>

      {path && (
        <div
          role="region"
          aria-live="polite"
          className="mt-3 rounded-panel bg-light-50 p-4 ring-1 ring-light-300 dark:bg-dark-100 dark:ring-dark-300"
        >
          {path === "create" && (
            <>
              <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-dark-1000">
                {t`Your board will have these lists`}
              </h2>
              <p className="text-[13px] text-light-900 dark:text-dark-900">
                {t`Rename, delete or add lists whenever you like.`}
              </p>
              {steps}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  isLoading={creating}
                  disabled={!canCreate}
                  onClick={() => void createFirstBoard()}
                >
                  {t`Create and open the board`}
                </Button>
              </div>
              {!canCreate && (
                <p className="mt-2 text-xs text-light-900 dark:text-dark-900">
                  {t`You don't have permission to create boards in this workspace.`}
                </p>
              )}
            </>
          )}
          {path === "import" && (
            <>
              <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-dark-1000">
                {t`Bring it from Trello`}
              </h2>
              <p className="mb-3 text-[13px] text-light-900 dark:text-dark-900">
                {t`Sign in to Trello, pick the boards and Aurora copies them. Trello stays as it is.`}
              </p>
              <Button
                disabled={!canCreate}
                onClick={() => openModal("IMPORT_BOARDS")}
              >
                {t`Import from Trello`}
              </Button>
            </>
          )}
          {path === "claude" && (
            <>
              <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-dark-1000">
                {t`Let Claude build it`}
              </h2>
              <p className="mb-2 text-[13px] text-light-900 dark:text-dark-900">
                {t`1. Open "Connect to Claude" and follow the steps: it takes a minute. 2. In Claude, ask something like:`}
              </p>
              <p className="mb-3 rounded-lg bg-light-200 px-3 py-2.5 font-mono text-xs text-neutral-900 dark:bg-dark-200 dark:text-dark-1000">
                {t`"Create a board called My week in Aurora with my tasks: gym Mon/Wed/Fri at 7am, deliver the report on Thursday, buy a gift by Saturday."`}
              </p>
              <Button
                onClick={() =>
                  void router.push(nav.href("/settings/connections"))
                }
              >
                {t`Open Connect to Claude`}
              </Button>
            </>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={onSkip}
        className="mt-5 text-[12.5px] text-light-800 hover:text-light-1000 dark:text-dark-800 dark:hover:text-dark-1000"
      >
        {t`I know how it works, skip`}
      </button>
    </section>
  );
}
