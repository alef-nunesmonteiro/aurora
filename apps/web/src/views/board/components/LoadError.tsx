import { t } from "@lingui/core/macro";
import { HiOutlineExclamationTriangle } from "react-icons/hi2";

/**
 * A page whose data didn't arrive: says so and offers to ask again, instead
 * of a loading shimmer that never ends.
 */
export function LoadError({
  title,
  onRetry,
  isRetrying = false,
}: {
  title: string;
  onRetry: () => void;
  isRetrying?: boolean;
}) {
  return (
    <section
      role="alert"
      className="flex flex-col items-center gap-3 glass rounded-panel px-6 py-12 text-center"
    >
      <HiOutlineExclamationTriangle className="h-8 w-8 text-[#ffb340]" />
      <p className="text-sm font-semibold text-dark-1000">{title}</p>
      <p className="max-w-sm text-xs text-dark-900">
        {t`Check that Aurora is running and try again.`}
      </p>
      <button
        type="button"
        onClick={onRetry}
        disabled={isRetrying}
        className="rounded-full bg-dark-1000 px-4 py-1.5 text-[13px] font-semibold text-dark-50 transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        {isRetrying ? t`Trying…` : t`Try again`}
      </button>
    </section>
  );
}
