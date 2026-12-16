import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  HiCheck,
  HiChevronDown,
  HiOutlineKey,
  HiOutlineSparkles,
} from "react-icons/hi2";

import type {
  AssistantModelsDtoOutput,
  AssistantStatusDtoOutput,
} from "@kan/api-client";
import {
  getGetAssistantModelsQueryKey,
  getGetAssistantStatusQueryKey,
  useAssistantClaudeLogout,
  useCancelAssistantClaudeLogin,
  useDeleteAssistantKey,
  useGetAssistantModels,
  usePickAssistantModel,
  useSaveAssistantKey,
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

type Models = AssistantModelsDtoOutput;
type Cloud = "openai" | "gemini";

const CLOUD: Record<
  Cloud,
  { name: string; placeholder: string; where: string; model: string }
> = {
  openai: {
    name: "OpenAI",
    placeholder: "sk-…",
    where: "https://platform.openai.com/api-keys",
    model: "gpt-5-mini",
  },
  gemini: {
    name: "Gemini",
    placeholder: "AIza…",
    where: "https://aistudio.google.com/apikey",
    model: "gemini-2.5-flash",
  },
};

/** "2.5 GB" from bytes. */
const gigabytes = (bytes: number) =>
  bytes ? `${(bytes / 1024 ** 3).toFixed(1).replace(".", ",")} GB` : "";

/** Pasting the user's own OpenAI or Gemini key, tested before it's saved. */
function KeyForm({
  provider,
  current,
  onProvider,
  onDone,
  onCancel,
}: {
  provider: Cloud;
  current: Models | undefined;
  onProvider: (provider: Cloud) => void;
  onDone: (response: unknown) => void;
  onCancel: () => void;
}) {
  const [key, setKey] = useState("");
  const [model, setModel] = useState(
    current?.cloud[provider].model ?? CLOUD[provider].model,
  );
  const save = useSaveAssistantKey({
    mutation: { onSuccess: (response) => onDone(response) },
  });
  useEffect(() => {
    setModel(current?.cloud[provider].model ?? CLOUD[provider].model);
    save.reset();
    // Only when the provider changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider]);

  const failure = save.error as { status?: number } | null;
  const error = !failure
    ? null
    : failure.status === 400
      ? t`This key didn't work. Check that you copied the whole key.`
      : t`Couldn't reach ${CLOUD[provider].name}. Check your internet and try again.`;
  const field =
    "mt-1 w-full rounded-lg bg-(--isl-hover) px-2.5 py-1.5 text-[12.5px] text-(--isl-fg) ring-1 ring-white/10 outline-none focus-visible:ring-(--isl-accent)";

  return (
    <form
      className="p-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ data: { provider, key: key.trim(), model } });
      }}
    >
      <b className="block text-[13px] text-(--isl-fg)">
        {t`Use ${CLOUD[provider].name} in the chat`}
      </b>
      <p className="mt-0.5 text-[11.5px] text-(--isl-fg2)">
        {t`Paste your API key. It stays on this computer, encrypted, and usage is billed to your account.`}
      </p>
      <div
        role="radiogroup"
        aria-label={t`Provider`}
        className="mt-2 flex rounded-lg bg-(--isl-hover) p-0.5"
      >
        {(Object.keys(CLOUD) as Cloud[]).map((item) => (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={item === provider}
            onClick={() => onProvider(item)}
            className={twMerge(
              "flex-1 rounded-md py-1 text-[12px] text-(--isl-fg2)",
              item === provider && "bg-(--isl-row) text-(--isl-fg)",
            )}
          >
            {CLOUD[item].name}
          </button>
        ))}
      </div>
      <label className="mt-2 block text-[11.5px] text-(--isl-fg2)">
        {t`API key`}
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          required
          minLength={10}
          value={key}
          onChange={(event) => setKey(event.target.value)}
          placeholder={CLOUD[provider].placeholder}
          aria-describedby="key-help key-error"
          className={field}
        />
      </label>
      <p id="key-help" className="mt-1 text-[11px] text-(--isl-fg3)">
        {t`Where to get it:`}{" "}
        <a
          href={CLOUD[provider].where}
          target="_blank"
          rel="noreferrer"
          className="text-(--isl-accent) underline-offset-2 hover:underline"
        >
          {CLOUD[provider].where.replace("https://", "")}
        </a>
      </p>
      <label className="mt-2 block text-[11.5px] text-(--isl-fg2)">
        {t`Model`}
        <input
          value={model}
          onChange={(event) => setModel(event.target.value)}
          spellCheck={false}
          className={field}
        />
      </label>
      {error && (
        <p
          id="key-error"
          role="alert"
          className="mt-2 text-[11.5px] text-[#ff6961]"
        >
          {error}
        </p>
      )}
      <div className="mt-3 flex justify-end gap-1.5">
        <button type="button" className={quiet} onClick={onCancel}>
          {t`Cancel`}
        </button>
        <button
          type="submit"
          className={primary}
          disabled={save.isPending || key.trim().length < 10}
        >
          {save.isPending ? t`Testing…` : t`Test and save`}
        </button>
      </div>
    </form>
  );
}

/**
 * The badge: who answers right now. A click opens the choices: any model
 * pulled in Ollama, Claude (sign-in), or OpenAI and Gemini with the user's
 * own key.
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
  const [keyFor, setKeyFor] = useState<Cloud | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const { login, logout, settings } = useStatusMutations();
  const { claude } = status;

  const { data: models } = useGetAssistantModels({
    query: { enabled: open, select: (response) => response.data },
  });
  // A new pick changes who answers: refresh the badge too.
  const onModels = (response: unknown) => {
    queryClient.setQueryData(getGetAssistantModelsQueryKey(), response);
    void queryClient.invalidateQueries({
      queryKey: getGetAssistantStatusQueryKey(),
    });
  };
  const pickModel = usePickAssistantModel({
    mutation: { onSuccess: onModels },
  });
  const deleteKey = useDeleteAssistantKey({
    mutation: { onSuccess: onModels },
  });

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (keyFor) setKeyFor(null);
      else setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, keyFor]);

  useEffect(() => {
    if (!open) setKeyFor(null);
  }, [open]);

  const item =
    "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] hover:bg-(--isl-hover) focus-visible:bg-(--isl-hover) focus-visible:outline-none";
  const heading =
    "px-2.5 pt-2 pb-1 text-[10.5px] font-semibold tracking-[0.06em] text-(--isl-fg3) uppercase";
  const check = (
    <HiCheck
      className="h-4 w-4 flex-none text-(--isl-accent)"
      aria-label={t`Selected`}
    />
  );
  const provider = models?.provider;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        title={t`Change model`}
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
        <HiChevronDown
          aria-hidden="true"
          className={twMerge(
            "h-3 w-3 transition-transform motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>
      {open && (
        <div
          role={keyFor ? "dialog" : "menu"}
          aria-label={keyFor ? t`API key` : t`Model`}
          className="absolute top-[calc(100%+6px)] right-0 z-30 max-h-[70vh] w-72 origin-top-right animate-[card-modal-in_200ms_ease-out] overflow-y-auto rounded-concentric bg-(--isl-row) p-1.5 ring-1 shadow-float ring-white/10 motion-reduce:animate-none"
        >
          {keyFor ? (
            <KeyForm
              provider={keyFor}
              current={models}
              onProvider={setKeyFor}
              onCancel={() => setKeyFor(null)}
              onDone={(response) => {
                onModels(response);
                setKeyFor(null);
                setOpen(false);
              }}
            />
          ) : (
            <>
              <p className={heading}>{t`On your computer`}</p>
              {!models ? (
                <p className="px-2.5 py-1.5 text-[12px] text-(--isl-fg3)">
                  {t`Loading…`}
                </p>
              ) : models.local.length ? (
                models.local.map((model) => {
                  const on =
                    provider === "ollama" && models.ollamaModel === model.name;
                  return (
                    <button
                      key={model.name}
                      type="button"
                      role="menuitemradio"
                      aria-checked={on}
                      className={item}
                      onClick={() => {
                        pickModel.mutate({
                          data: { provider: "ollama", model: model.name },
                        });
                        setOpen(false);
                      }}
                    >
                      <span className="truncate">
                        {model.name}{" "}
                        <small className="text-(--isl-fg3)">
                          {gigabytes(model.size)}
                        </small>
                      </span>
                      {on && check}
                    </button>
                  );
                })
              ) : (
                <p className="px-2.5 py-1.5 text-[12px] text-(--isl-fg2)">
                  {t`No local model. Open Ollama and download one, like qwen3:4b.`}
                </p>
              )}

              <p className={heading}>Claude</p>
              {claude.signedIn ? (
                <>
                  {MODELS.map((model) => {
                    const on =
                      provider === "anthropic" && claude.model === model.key;
                    return (
                      <button
                        key={model.key}
                        type="button"
                        role="menuitemradio"
                        aria-checked={on}
                        className={item}
                        onClick={() => {
                          pickModel.mutate({ data: { provider: "claude" } });
                          settings.mutate({
                            data: { model: model.key, localOnly: false },
                          });
                          setOpen(false);
                        }}
                      >
                        <span>{model.name}</span>
                        <span className="text-[11.5px] text-(--isl-fg2)">
                          {on ? check : model.cost()}
                        </span>
                      </button>
                    );
                  })}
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
              ) : claude.available ? (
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
              ) : (
                <p className="px-2.5 py-1.5 text-[12px] text-(--isl-fg3)">
                  {t`Sign-in isn't available on this computer.`}
                </p>
              )}

              <p className={heading}>{t`With your own key`}</p>
              {(Object.keys(CLOUD) as Cloud[]).map((cloud) => {
                const saved = models?.cloud[cloud];
                const on = provider === cloud;
                return saved?.hasKey ? (
                  <div key={cloud} className="flex items-center gap-1">
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={on}
                      className={item}
                      onClick={() => {
                        pickModel.mutate({ data: { provider: cloud } });
                        setOpen(false);
                      }}
                    >
                      <span className="truncate">
                        {CLOUD[cloud].name}{" "}
                        <small className="text-(--isl-fg3)">
                          {saved.model}
                        </small>
                      </span>
                      {on && check}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => deleteKey.mutate({ provider: cloud })}
                      className="flex-none rounded-md px-2 py-1 text-[11px] text-(--isl-fg3) hover:bg-(--isl-hover) hover:text-[#ff6961]"
                      aria-label={t`Remove the ${CLOUD[cloud].name} key`}
                    >
                      {t`Remove`}
                    </button>
                  </div>
                ) : (
                  <button
                    key={cloud}
                    type="button"
                    role="menuitem"
                    className={item}
                    onClick={() => setKeyFor(cloud)}
                  >
                    <span>{CLOUD[cloud].name}</span>
                    <span className="inline-flex items-center gap-1 text-[11.5px] text-(--isl-fg2)">
                      <HiOutlineKey
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      {t`Add key`}
                    </span>
                  </button>
                );
              })}

              <div className="my-1 border-t border-white/[0.06]" />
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
            </>
          )}
        </div>
      )}
    </div>
  );
}
