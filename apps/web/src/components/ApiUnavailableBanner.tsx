import type { Mutation } from "@tanstack/react-query";
import { t } from "@lingui/core/macro";
import { Transition } from "@headlessui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { HiOutlineSignalSlash } from "react-icons/hi2";

// The web proxy answers API_UNAVAILABLE when the API is down; a gateway
// status or a fetch that never got an answer (TypeError) means the same.
const isUnreachable = (error: unknown) => {
  if (!error) return false;
  if (error instanceof TypeError) return true;
  const { status, data } = error as {
    status?: number;
    data?: { code?: string };
  };
  return (
    data?.code === "API_UNAVAILABLE" ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
};

type AnyMutation = Mutation<unknown, unknown, unknown, unknown>;

/**
 * A floating island at the bottom while the API can't be reached, from a read
 * or from a change that failed. "Try again" re-sends the changes that didn't
 * go through and refetches what is on screen.
 */
export function ApiUnavailableBanner() {
  const queryClient = useQueryClient();
  const [unavailable, setUnavailable] = useState(false);
  const [unsaved, setUnsaved] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const failed = useRef(new Set<AnyMutation>());

  useEffect(() => {
    const clear = () => {
      setUnavailable(false);
      failed.current.clear();
      setUnsaved(0);
    };
    const offQueries = queryClient.getQueryCache().subscribe(({ query }) => {
      if (isUnreachable(query.state.error)) setUnavailable(true);
      else if (query.state.status === "success") clear();
    });
    const offMutations = queryClient
      .getMutationCache()
      .subscribe(({ mutation }) => {
        if (!mutation) return;
        const m = mutation as AnyMutation;
        if (m.state.status === "error" && isUnreachable(m.state.error)) {
          failed.current.add(m);
          setUnsaved(failed.current.size);
          setUnavailable(true);
        } else if (m.state.status === "success") {
          clear();
        }
      });
    const offline = () => setUnavailable(true);
    window.addEventListener("offline", offline);
    return () => {
      offQueries();
      offMutations();
      window.removeEventListener("offline", offline);
    };
  }, [queryClient]);

  const retry = async () => {
    if (retrying) return;
    setRetrying(true);
    const pending = [...failed.current];
    failed.current.clear();
    setUnsaved(0);
    await Promise.allSettled([
      ...pending.map((m) => m.execute(m.state.variables)),
      queryClient.refetchQueries({ type: "active" }),
    ]);
    setRetrying(false);
  };

  return (
    <div
      aria-live="assertive"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-[79] flex justify-center px-4"
    >
      <Transition
        show={unavailable}
        enter="transition duration-200 ease-out motion-reduce:duration-0"
        enterFrom="translate-y-2 opacity-0"
        enterTo="translate-y-0 opacity-100"
        leave="transition duration-150 ease-in motion-reduce:duration-0"
        leaveFrom="translate-y-0 opacity-100"
        leaveTo="translate-y-2 opacity-0"
      >
        <div
          role="alert"
          className="follows-theme island-surface pointer-events-auto flex max-w-[28rem] items-center gap-3 rounded-panel py-2.5 pr-2.5 pl-2.5 text-white ring-1 shadow-float ring-white/10"
        >
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-500/20 text-red-300"
          >
            <HiOutlineSignalSlash className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] leading-tight font-semibold">
              {t`No connection to the server`}
            </p>
            <p className="mt-0.5 truncate text-xs text-white/60">
              {unsaved > 0
                ? t`Your last changes weren't saved.`
                : t`What you see may be out of date.`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void retry()}
            disabled={retrying}
            className="h-7 shrink-0 rounded-full bg-white/15 px-3 text-[13px] font-semibold text-white transition-[background-color,transform] duration-150 ease-out hover:bg-white/25 active:scale-[0.97] disabled:opacity-60 motion-reduce:transition-none"
          >
            {retrying ? t`Trying…` : t`Try again`}
          </button>
        </div>
      </Transition>
    </div>
  );
}
