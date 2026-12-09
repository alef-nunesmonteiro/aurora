import { t } from "@lingui/core/macro";
import { useSyncExternalStore } from "react";

import type { GradientBackground } from "~/utils/boardBackgrounds";
import SpaceScene from "~/components/SpaceScene";
import { ThemeLanguageButtons } from "~/components/ThemeLanguageButtons";
import { boardBackgroundLabel } from "~/utils/boardBackgrounds";
import { twMerge } from "~/utils/twMerge";

/** The skies the sign-in screen can show, also offered as board wallpapers. */
const SKIES = ["ink", "satin", "tide", "halo"] as const;
type Sky = (typeof SKIES)[number] & GradientBackground;

/** Each sky's swatch in the island: its colours in a small disc. */
const SWATCHES: Record<Sky, string> = {
  ink: "conic-gradient(from 200deg, #225493, #f65a4d, #b4b2c7, #871926, #64477f, #225493)",
  satin:
    "conic-gradient(from 90deg, #f65a4d, #d2bec0, #64477f, #225493, #a2355e, #f65a4d)",
  tide: "linear-gradient(180deg, #b4b2c7 0%, #64477f 40%, #225493 62%, #f65a4d 100%)",
  halo: "radial-gradient(circle at 75% 20%, #ffd98f, transparent 55%), radial-gradient(circle at 20% 60%, #7ef0c8, transparent 55%), radial-gradient(circle at 60% 80%, #ff9cc8, transparent 55%), #b39cff",
};

const SKY_KEY = "aurora-sign-in-sky";

const isSky = (value: string | null): value is Sky =>
  SKIES.includes(value as Sky);

// The sky picked on this device, kept in storage; a picked sky that can't be
// stored still holds for this visit.
const SKY_EVENT = "aurora-sign-in-sky";
let visitSky: Sky | null = null;
const readSky = (): Sky => {
  if (visitSky) return visitSky;
  try {
    const saved = localStorage.getItem(SKY_KEY);
    if (isSky(saved)) return saved;
  } catch {
    // Storage blocked: the default.
  }
  return "ink";
};
const subscribeSky = (onChange: () => void) => {
  window.addEventListener(SKY_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SKY_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
};

/** The sky last picked on this device; Ink until then. */
const useSky = () => {
  const sky = useSyncExternalStore(subscribeSky, readSky, (): Sky => "ink");
  const pick = (next: Sky) => {
    visitSky = next;
    try {
      localStorage.setItem(SKY_KEY, next);
    } catch {
      // Storage blocked: visitSky keeps it for this visit.
    }
    window.dispatchEvent(new Event(SKY_EVENT));
  };
  return [sky, pick] as const;
};

const TICK_MS = 15_000;
const subscribeClock = (onChange: () => void) => {
  const id = setInterval(onChange, TICK_MS);
  return () => clearInterval(id);
};

/**
 * The current time, ticking every 15s. Null on the server and while
 * hydrating, so the markup never disagrees with the client's clock.
 */
export const useNow = () => {
  const tick = useSyncExternalStore(
    subscribeClock,
    () => Math.floor(Date.now() / TICK_MS),
    () => null,
  );
  return tick === null ? null : new Date();
};

/** Good morning, afternoon or evening; evening starts at 17:45, with the daily review. */
export const greetingFor = (now: Date) => {
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (minutes < 5 * 60) return t`Good evening`;
  if (minutes < 12 * 60) return t`Good morning`;
  if (minutes < 17 * 60 + 45) return t`Good afternoon`;
  return t`Good evening`;
};

/**
 * The sign-in screens (design-system/kan-cockpit): a flowing sky, an acrylic
 * panel inside a thin ring of glass, and an island at the bottom holding the
 * sky, the theme and the language.
 */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  /** A quiet line under the title, such as today's date. */
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const [sky, setSky] = useSky();
  const now = useNow();

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center px-5 pt-[calc(var(--titlebar-height,0px)+2.5rem)] pb-28 text-light-1000 dark:text-dark-1000">
      <SpaceScene scene={sky} className="fixed" />
      <div aria-hidden="true" className="auth-grain" />

      <div className="auth-ring relative w-full max-w-[404px]">
        <div className="auth-panel p-6">
          <div className="mb-8 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[13px] leading-[18px] font-medium text-light-900 dark:text-dark-900">
              <svg
                viewBox="-30 -30 60 60"
                aria-hidden="true"
                className="h-3 w-3"
              >
                <path
                  d="M0 -28 Q3 -3 26 0 Q3 3 0 28 Q-3 3 -26 0 Q-3 -3 0 -28 Z"
                  fill="currentColor"
                />
              </svg>
              Aurora
            </span>
            {now && (
              <time
                dateTime={now.toISOString()}
                className="font-mono text-xs leading-4 font-medium text-light-900 dark:text-dark-900"
              >
                {now.toLocaleTimeString(undefined, {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            )}
          </div>

          <h1 className="text-[28px] leading-[34px] font-bold tracking-[-0.4px]">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 text-[15px] leading-[22px] text-light-900 first-letter:uppercase dark:text-dark-900">
              {subtitle}
            </p>
          )}

          <div className="mt-6">{children}</div>

          {footer && (
            <p className="mt-4 text-center text-xs leading-4 text-light-900 dark:text-dark-900">
              {footer}
            </p>
          )}
        </div>
      </div>

      {/* The base of the screen: the island waits hidden until the pointer
          reaches it, or a key lands on it. Touch screens, with no pointer to
          hover, always show it. */}
      <div className="group/base fixed inset-x-0 bottom-0 z-10 flex h-28 items-end justify-center pb-4">
        <nav
          aria-label={t`Sky`}
          className="auth-island flex translate-y-3 items-center gap-1 rounded-full p-1.5 opacity-0 transition-[opacity,transform] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-focus-within/base:translate-y-0 group-focus-within/base:opacity-100 group-hover/base:translate-y-0 group-hover/base:opacity-100 motion-reduce:translate-y-0 motion-reduce:transition-none [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100"
        >
          {SKIES.map((option) => {
            const isCurrent = option === sky;
            const label = boardBackgroundLabel(option);
            return (
              <button
                key={option}
                type="button"
                onClick={() => setSky(option)}
                aria-pressed={isCurrent}
                aria-label={label}
                title={label}
                className={twMerge(
                  "flex h-8 items-center rounded-full px-2 text-xs font-medium text-light-900 transition-colors duration-150 hover:bg-black/5 hover:text-light-1000 active:scale-[0.97] dark:text-dark-900 dark:hover:bg-white/[0.06] dark:hover:text-dark-1000",
                  isCurrent &&
                    "gap-[7px] bg-black/[0.08] pr-3 text-light-1000 dark:bg-white/[0.12] dark:text-dark-1000",
                )}
              >
                <span
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgba(255,255,255,0.25)]"
                  style={{ background: SWATCHES[option] }}
                />
                {/* Only the current sky shows its name, opening like a tab. */}
                <span
                  aria-hidden="true"
                  className={twMerge(
                    "overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                    isCurrent
                      ? "max-w-[64px] opacity-100"
                      : "max-w-0 opacity-0",
                  )}
                >
                  {label}
                </span>
              </button>
            );
          })}
          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px bg-black/10 dark:bg-white/10"
          />
          <ThemeLanguageButtons placement="inline" />
        </nav>
      </div>
    </main>
  );
}
