import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { HiCheck, HiOutlineSparkles } from "react-icons/hi2";

import type { AssistantStatusDtoOutput } from "@kan/api-client";
import {
  getGetAssistantStatusQueryKey,
  useAssistantClaudeLogout,
  useCancelAssistantClaudeLogin,
  useStartAssistantClaudeLogin,
  useUpdateAssistantClaudeSettings,
} from "@kan/api-client/hooks";

import { twMerge } from "~/utils/twMerge";

type Status = AssistantStatusDtoOutput;
type ModelKey = Status["claude"]["model"];

const BILLING_URL = "https://platform.claude.com/settings/billing";

const MODELS: { key: ModelKey; name: string; cost: () => string }[] = [
  { key: "haiku", name: "Claude Haiku 5.5", cost: () => t`the cheapest` },
  { key: "sonnet", name: "Claude Sonnet 5.5", cost: () => t`20× Haiku` },
  { key: "opus", name: "Claude Opus 5.5", cost: () => t`40× Haiku` },
];

const button =
  "inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-[background-color,transform] active:scale-[.97] disabled:opacity-60";
const primary = `${button} bg-(--isl-fg) text-(--isl-row) hover:opacity-90`;
const secondary = `${button} bg-(--isl-hover) hover:bg-(--isl-sep)`;
const quiet = `${button} px-1.5 text-(--isl-fg2) hover:text-(--isl-fg)`;

/** Each change answers with the new status: put it straight in the cache. */
function useStatusMutations() {
  const queryClient = useQueryClient();
  const onSuccess = (response: unknown) =>
    queryClient.setQueryData(getGetAssistantStatusQueryKey(), response);
  return {
    login: useStartAssistantClaudeLogin({ mutation: { onSuccess } }),
    cancel: useCancelAssistantClaudeLogin({ mutation: { onSuccess } }),
    logout: useAssistantClaudeLogout({ mutation: { onSuccess } }),
    settings: useUpdateAssistantClaudeSettings({ mutation: { onSuccess } }),
  };
}

/**
 * On the panel's home: why to sign in to Claude, the wait while the browser
 * is open, and what went wrong if it did. Nothing once Claude answers.
 */
export function ClaudeInvite({ status }: { status: Status }) {
  const { login, cancel, logout } = useStatusMutations();
  const { claude } = status;
  if (!claude.available) return null;
  if (claude.signedIn && claude.problem !== "no_credits") return null;
  if (claude.signedIn && claude.localOnly) return null;

  const mark = (
    <span
      aria-hidden="true"
      className="grid h-[30px] w-[30px] flex-none place-items-center rounded-[9px] bg-[#d97757] text-sm font-bold text-white"
    >
      <HiOutlineSparkles className="h-4 w-4" />
    </span>
  );

  if (claude.login === "waiting")
    return (
      <section
        role="status"
        className="flex flex-col gap-2.5 rounded-concentric bg-(--isl-row) p-3.5"
      >
        <div className="flex items-start gap-2.5 text-xs text-(--isl-fg2)">
          <span className="mt-0.5 h-3.5 w-3.5 flex-none animate-spin rounded-full border-[1.5px] border-(--isl-sep) border-t-(--isl-fg2) motion-reduce:animate-none" />
          <span>
            <b className="block text-[13px] text-(--isl-fg)">
              {t`Approve in the browser`}
            </b>
            {t`We opened Anthropic's sign-in page. Once you approve, Aurora comes back on its own.`}
          </span>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            className={secondary}
            disabled={cancel.isPending}
            onClick={() => cancel.mutate()}
          >
            {t`Cancel`}
          </button>
          <button
            type="button"
            className={quiet}
            onClick={() => {
              // A second login replaces the first one's page.
              cancel.mutate(undefined, { onSuccess: () => login.mutate() });
            }}
          >
            {t`Open the page again`}
          </button>
        </div>
      </section>
    );

  if (claude.signedIn && claude.problem === "no_credits")
    return (
      <section className="flex items-start gap-2.5 rounded-concentric bg-(--isl-row) p-3.5">
        {mark}
        <div className="flex min-w-0 flex-col gap-2">
          <div>
            <b className="block text-[13.5px]">{t`Claude has no credits`}</b>
            <p className="mt-0.5 text-xs text-[#ffb340]">
              {t`You're signed in, but the Claude Console account has no credits left. Meanwhile, the local model keeps answering.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <a
              href={BILLING_URL}
              target="_blank"
              rel="noreferrer"
              className={primary}
            >
              {t`Add credits`}
            </a>
            <button
              type="button"
              className={quiet}
              onClick={() => logout.mutate()}
            >
              {t`Sign out`}
            </button>
          </div>
        </div>
      </section>
    );

  return (
    <section className="flex flex-col gap-2.5 rounded-concentric bg-(--isl-row) p-3.5">
      <div className="flex items-start gap-2.5">
        {mark}
        <div>
          <b className="block text-[13.5px]">{t`Better answers with Claude`}</b>
          <p className="mt-0.5 text-xs text-(--isl-fg2)">
            {t`The model on this computer is small and sometimes gets lost. With Claude, Aurora understands better and handles your cards more accurately.`}
          </p>
          {claude.problem && (
            <p className="mt-1 text-xs text-[#ffb340]">
              {claude.problem === "timeout"
                ? t`The sign-in wasn't approved in time. Try again.`
                : t`The sign-in didn't work. Try again.`}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={primary}
          disabled={login.isPending}
          onClick={() => login.mutate()}
        >
          {t`Sign in with Claude`}
        </button>
        <small className="text-[11.5px] text-(--isl-fg3)">
          {t`Billed to your Claude Console account, not your subscription.`}
        </small>
      </div>
    </section>
  );
}

/**
 * The badge: who answers right now. A click opens the choices: the Claude
 * model, the local model only, signing in or out.
 */
export function ModelBadge({
  status,
  loading,
  online,
  onOpenLimits,
}: {
  status: Status;
  loading: boolean;
  online: boolean;
  /** Opens the guardrails sheet. */
  onOpenLimits: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { login, logout, settings } = useStatusMutations();
  const { claude } = status;

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const item =
    "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] hover:bg-(--isl-hover) focus-visible:bg-(--isl-hover) focus-visible:outline-none";
  const pick = (change: { model?: ModelKey; localOnly?: boolean }) => {
    settings.mutate({ data: change });
    setOpen(false);
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        title={
          !online
            ? t`The local model is off`
            : status.local
              ? t`${status.model}, running on your computer`
              : t`${status.model}, running on Anthropic's servers`
        }
        className={twMerge(
          "inline-flex h-[26px] items-center gap-1.5 rounded-full bg-(--isl-row) px-2.5 text-[11px] font-medium whitespace-nowrap text-(--isl-fg2) transition-colors hover:bg-(--isl-hover) hover:text-(--isl-fg)",
          open && "bg-(--isl-hover) text-(--isl-fg)",
        )}
      >
        {loading ? (
          <span className="h-2.5 w-2.5 animate-spin rounded-full border-[1.5px] border-(--isl-sep) border-t-(--isl-fg2) motion-reduce:animate-none" />
        ) : (
          <i
            className={twMerge(
              "h-1.5 w-1.5 rounded-full",
              !online
                ? "bg-(--isl-fg3)"
                : status.local
                  ? "bg-[#30d158]"
                  : "bg-[#64d2ff]",
            )}
          />
        )}
        {/* The model by name, so it's clear who answers. */}
        {status.local ? t`${status.model}, local` : status.model}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute top-[calc(100%+6px)] right-0 z-30 w-64 origin-top-right animate-[card-modal-in_200ms_ease-out] rounded-concentric bg-(--isl-row) p-1.5 ring-1 shadow-float ring-white/10 motion-reduce:animate-none"
        >
          {claude.signedIn ? (
            <>
              <p className="mb-1 border-b border-white/[0.06] px-2.5 pt-1.5 pb-2 text-[11.5px] text-(--isl-fg2)">
                <b className="block text-[13px] text-(--isl-fg)">
                  {t`Claude Console account`}
                </b>
                {t`Signed in on this computer`}
              </p>
              {MODELS.map((model) => {
                const on = !claude.localOnly && claude.model === model.key;
                return (
                  <button
                    key={model.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={on}
                    className={item}
                    onClick={() => pick({ model: model.key, localOnly: false })}
                  >
                    <span>{model.name}</span>
                    <span className="text-[11.5px] text-(--isl-fg2)">
                      {on ? (
                        <HiCheck
                          className="h-4 w-4 text-(--isl-accent)"
                          aria-label={t`Selected`}
                        />
                      ) : (
                        model.cost()
                      )}
                    </span>
                  </button>
                );
              })}
              <button
                type="button"
                role="menuitemradio"
                aria-checked={claude.localOnly}
                className={item}
                onClick={() => pick({ localOnly: true })}
              >
                <span>{t`Use only the local model`}</span>
                {claude.localOnly && (
                  <HiCheck
                    className="h-4 w-4 text-(--isl-accent)"
                    aria-label={t`Selected`}
                  />
                )}
              </button>
              <button
                type="button"
                role="menuitem"
                className={item}
                onClick={() => {
                  onOpenLimits();
                  setOpen(false);
                }}
              >
                {t`Limits`}
              </button>
              <button
                type="button"
                role="menuitem"
                className={twMerge(item, "text-[#ff6961]")}
                onClick={() => {
                  logout.mutate();
                  setOpen(false);
                }}
              >
                {t`Sign out of Claude`}
              </button>
            </>
          ) : (
            <>
              <p className="mb-1 border-b border-white/[0.06] px-2.5 pt-1.5 pb-2 text-[11.5px] text-(--isl-fg2)">
                <b className="block text-[13px] text-(--isl-fg)">
                  {status.model}
                </b>
                {t`Runs on your computer, through Ollama`}
              </p>
              <button
                type="button"
                role="menuitem"
                className={item}
                onClick={() => {
                  onOpenLimits();
                  setOpen(false);
                }}
              >
                {t`Limits`}
              </button>
              {claude.available && (
                <button
                  type="button"
                  role="menuitem"
                  className={item}
                  disabled={claude.login === "waiting"}
                  onClick={() => {
                    login.mutate();
                    setOpen(false);
                  }}
                >
                  {t`Sign in with Claude`}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
