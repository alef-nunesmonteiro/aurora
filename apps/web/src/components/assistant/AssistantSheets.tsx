import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { HiOutlineXMark } from "react-icons/hi2";

import type { AssistantPreferencesDtoOutput } from "@kan/api-client";
import {
  getGetAssistantPreferencesQueryKey,
  useGetAssistantPreferences,
  useUpdateAssistantPreferences,
} from "@kan/api-client/hooks";

import { twMerge } from "~/utils/twMerge";

type Preferences = AssistantPreferencesDtoOutput;
type Skill = Preferences["skills"][number];

export type SheetKind = "skills" | "limits";

const button =
  "inline-flex h-8 items-center rounded-full px-3.5 text-xs font-semibold transition-[background-color,transform] active:scale-[.97] disabled:opacity-60";
const field =
  "w-full rounded-block border-0 bg-(--isl-row) px-3 py-2 text-base text-(--isl-fg) placeholder:text-(--isl-fg3) focus:ring-2 focus:ring-(--isl-accent) focus:outline-none sm:text-[13px]";

function usePreferences() {
  const queryClient = useQueryClient();
  const { data } = useGetAssistantPreferences({
    query: { select: (res) => res.data },
  });
  const update = useUpdateAssistantPreferences({
    mutation: {
      onSuccess: (response) =>
        queryClient.setQueryData(
          getGetAssistantPreferencesQueryKey(),
          response,
        ),
    },
  });
  return {
    preferences: data,
    save: (change: Partial<Omit<Preferences, "changesToday">>) =>
      update.mutateAsync({ data: change }),
  };
}

/**
 * A sheet that rises from the panel's foot: focus goes in, Esc or a press
 * outside closes it, and focus goes back to what opened it.
 */
export function AssistantSheet({
  kind,
  onClose,
  onNotice,
}: {
  kind: SheetKind | null;
  onClose: () => void;
  onNotice: (text: string, undo?: () => void) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!kind) return;
    opener.current = document.activeElement as HTMLElement | null;
    const timer = setTimeout(
      () =>
        ref.current
          ?.querySelector<HTMLElement>("input, textarea, button")
          ?.focus(),
      60,
    );
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Only the sheet closes, not the whole panel.
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKey, true);
      opener.current?.focus();
    };
  }, [kind, onClose]);

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className={twMerge(
          "absolute inset-0 z-20 bg-black/40 transition-opacity duration-300 motion-reduce:transition-none",
          kind ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <section
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={kind === "skills" ? t`Skills` : t`Model and limits`}
        className={twMerge(
          "absolute inset-x-0 bottom-0 z-30 max-h-[80%] overflow-y-auto rounded-t-[20px] rounded-b-panel bg-(--isl-row) p-3.5 ring-1 shadow-float ring-white/[0.08] transition-transform duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
          kind ? "visible translate-y-0" : "invisible translate-y-[105%]",
        )}
      >
        {kind === "skills" && (
          <SkillsBody onClose={onClose} onNotice={onNotice} />
        )}
        {kind === "limits" && <LimitsBody onClose={onClose} />}
      </section>
    </>
  );
}

function SheetHead({
  title,
  sub,
  onClose,
}: {
  title: string;
  sub: string;
  onClose: () => void;
}) {
  return (
    <>
      <h4 className="flex items-center justify-between text-[15px] font-semibold">
        {title}
        <button
          type="button"
          onClick={onClose}
          aria-label={t`Close`}
          className="grid h-8 w-8 place-items-center rounded-full text-(--isl-fg2) hover:bg-(--isl-hover) hover:text-(--isl-fg)"
        >
          <HiOutlineXMark className="h-4 w-4" />
        </button>
      </h4>
      <p className="mb-3 text-xs text-(--isl-fg2)">{sub}</p>
    </>
  );
}

function SkillsBody({
  onClose,
  onNotice,
}: {
  onClose: () => void;
  onNotice: (text: string, undo?: () => void) => void;
}) {
  const { preferences, save } = usePreferences();
  const skills = preferences?.skills ?? [];
  const [editing, setEditing] = useState(-1);
  const [trigger, setTrigger] = useState("");
  const [steps, setSteps] = useState("");
  const [problem, setProblem] = useState("");

  const reset = () => {
    setEditing(-1);
    setTrigger("");
    setSteps("");
    setProblem("");
  };

  const submit = async () => {
    const phrase = trigger.trim();
    const list = steps
      .split("\n")
      .map((step) => step.trim())
      .filter(Boolean);
    if (!phrase || !list.length) {
      setProblem(
        !phrase
          ? t`Write the phrase that turns the skill on.`
          : t`Write at least one step.`,
      );
      return;
    }
    const next: Skill[] =
      editing >= 0
        ? skills.map((skill, i) =>
            i === editing ? { trigger: phrase, steps: list } : skill,
          )
        : [...skills, { trigger: phrase, steps: list }];
    await save({ skills: next });
    onNotice(editing >= 0 ? t`Skill updated` : t`Skill saved`);
    reset();
  };

  const remove = async (index: number) => {
    const before = skills;
    const gone = skills[index];
    await save({ skills: skills.filter((_, i) => i !== index) });
    onNotice(t`Skill "${gone?.trigger ?? ""}" deleted`, () => {
      void save({ skills: before });
    });
  };

  return (
    <>
      <SheetHead
        title={t`Skills`}
        sub={t`Your shortcuts. Write the phrase and Aurora follows the steps, always asking before it changes anything.`}
        onClose={onClose}
      />
      {skills.length === 0 && (
        <p className="mb-3 rounded-block bg-(--isl-hover) px-3 py-2.5 text-xs text-(--isl-fg2)">
          {t`No skills yet. Create the first one below, e.g. "close the day".`}
        </p>
      )}
      {skills.map((skill, index) => (
        <div
          key={`${skill.trigger}-${index}`}
          className="mb-2 rounded-block bg-(--isl-hover) p-3"
        >
          <span className="text-xs font-semibold text-[#ffd60a]">
            “{skill.trigger}”
          </span>
          <ol className="mt-1.5 ml-4 list-decimal text-xs text-(--isl-fg2)">
            {skill.steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
          <div className="mt-2 flex gap-1.5">
            <button
              type="button"
              className={twMerge(button, "bg-(--isl-row) hover:bg-(--isl-sep)")}
              onClick={() => {
                setEditing(index);
                setTrigger(skill.trigger);
                setSteps(skill.steps.join("\n"));
                setProblem("");
              }}
            >
              {t`Edit`}
            </button>
            <button
              type="button"
              className={twMerge(button, "text-[#ff6961] hover:bg-(--isl-row)")}
              onClick={() => void remove(index)}
            >
              {t`Delete`}
            </button>
          </div>
        </div>
      ))}
      <form
        className="mt-3 flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className="flex flex-col gap-1 text-xs text-(--isl-fg2)">
          {t`Phrase that turns it on`}
          <input
            value={trigger}
            onChange={(event) => setTrigger(event.target.value)}
            placeholder={t`e.g. close the day`}
            aria-describedby="skill-problem"
            maxLength={80}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-(--isl-fg2)">
          {t`What to do, one step per line`}
          <textarea
            value={steps}
            onChange={(event) => setSteps(event.target.value)}
            rows={3}
            placeholder={t`Read what's still open today\nPropose moving it to tomorrow`}
            aria-describedby="skill-problem"
            className={twMerge(field, "resize-y")}
          />
        </label>
        <p id="skill-problem" className="min-h-4 text-xs text-[#ff6961]">
          {problem}
        </p>
        <div className="flex justify-end gap-1.5">
          {editing >= 0 && (
            <button
              type="button"
              onClick={reset}
              className={twMerge(
                button,
                "bg-(--isl-hover) hover:bg-(--isl-sep)",
              )}
            >
              {t`Cancel editing`}
            </button>
          )}
          <button
            type="submit"
            className={twMerge(button, "bg-(--isl-accent) text-white")}
          >
            {editing >= 0 ? t`Save changes` : t`Save skill`}
          </button>
        </div>
      </form>
    </>
  );
}

function Rule({
  children,
  hint,
  aside,
}: {
  children: ReactNode;
  hint: string;
  aside: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-white/[0.06] py-2.5 last:border-0">
      <div className="min-w-0 flex-1 text-[13px]">
        {children}
        <small className="block text-[11.5px] text-(--isl-fg2)">{hint}</small>
      </div>
      {aside}
    </div>
  );
}

function LimitsBody({ onClose }: { onClose: () => void }) {
  const { preferences, save } = usePreferences();
  const [saved, setSaved] = useState("");
  const locked = (
    <span className="flex-none text-[11px] whitespace-nowrap text-(--isl-fg3)">
      {t`always on`}
    </span>
  );
  const number = (
    key: "maxSteps" | "dailyChanges",
    min: number,
    max: number,
    label: string,
  ) => (
    <input
      type="number"
      min={min}
      max={max}
      aria-label={label}
      key={`${key}-${preferences?.[key] ?? ""}`}
      defaultValue={preferences?.[key]}
      onBlur={(event) => {
        const raw = Math.round(Number(event.target.value));
        const value = Math.min(
          max,
          Math.max(min, Number.isFinite(raw) ? raw : min),
        );
        event.target.value = String(value);
        if (value === preferences?.[key]) return;
        void save({ [key]: value }).then(() => setSaved(t`Saved`));
      }}
      className="w-16 flex-none rounded-lg border-0 bg-(--isl-hover) px-2 py-1.5 text-center text-base text-(--isl-fg) focus:ring-2 focus:ring-(--isl-accent) focus:outline-none sm:text-[13px]"
    />
  );

  return (
    <>
      <SheetHead
        title={t`Model and limits`}
        sub={t`These limits hold for any model, local or Claude.`}
        onClose={onClose}
      />
      <Rule
        hint={t`Moving, creating, finishing: a button asks for your OK first.`}
        aside={locked}
      >
        {t`Confirm before changing anything`}
      </Rule>
      <Rule hint={t`It never sees or changes other workspaces.`} aside={locked}>
        {t`Only this workspace`}
      </Rule>
      <Rule
        hint={t`How many tools it uses before answering (1 to 10).`}
        aside={number("maxSteps", 1, 10, t`Steps per question`)}
      >
        {t`Steps per question`}
      </Rule>
      <Rule
        hint={
          preferences
            ? t`Past this it only reads and suggests (1 to 200). Today: ${preferences.changesToday}.`
            : t`Past this it only reads and suggests (1 to 200).`
        }
        aside={number("dailyChanges", 1, 200, t`Changes a day`)}
      >
        {t`Changes a day`}
      </Rule>
      <Rule
        hint={t`It says "proposed", and "done" only after you confirm.`}
        aside={locked}
      >
        {t`Never says "done" before your OK`}
      </Rule>
      <p
        role="status"
        className="min-h-4 text-right text-[11.5px] text-[#30d158]"
      >
        {saved}
      </p>
    </>
  );
}
