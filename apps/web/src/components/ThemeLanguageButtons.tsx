import { t } from "@lingui/core/macro";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { HiCheck, HiLanguage, HiMoon, HiSun } from "react-icons/hi2";

import { useLocalisation } from "~/hooks/useLocalisation";
import { localeNames } from "~/locales";
import { twMerge } from "~/utils/twMerge";

const BUTTON =
  "relative grid h-7 w-7 place-items-center rounded-full backdrop-blur-md transition-colors";

const PLACEMENT = {
  // Left of the bottom island, over the sky: quiet white buttons that only
  // show while the island is hovered (or something in it has focus).
  island: {
    wrapper:
      "pointer-events-auto absolute right-full bottom-1.5 hidden items-center gap-1.5 pr-6 opacity-0 transition-opacity duration-200 group-focus-within/bottom:opacity-100 group-hover/bottom:opacity-100 motion-reduce:transition-none md:flex",
    button: "bg-white/10 text-white/70 hover:bg-white/20 hover:text-white",
    open: "bg-white/20 text-white",
    // Opens upwards, over the sky, always dark like the island.
    menu: "follows-theme island-surface bottom-full mb-2 text-dark-1000 ring-white/10",
  },
  // A corner of a plain page (sign-in): always there, light or dark. In the
  // desktop app it drops below the window buttons (--titlebar-height).
  corner: {
    wrapper:
      "fixed top-[calc(var(--titlebar-height,0px)+1rem)] right-4 z-10 flex items-center gap-1.5",
    button:
      "bg-light-200 text-light-900 hover:bg-light-300 hover:text-light-1000 dark:bg-white/10 dark:text-white/70 dark:hover:bg-white/20 dark:hover:text-white",
    open: "bg-light-300 text-light-1000 dark:bg-white/20 dark:text-white",
    menu: "top-full mt-2 bg-white/90 text-light-1000 ring-black/5 dark:bg-[#1c1c1e]/90 dark:text-dark-1000 dark:ring-white/10",
  },
  // Inside an island of its own (sign-in): flat 32px buttons, menu opening up.
  inline: {
    wrapper: "flex items-center gap-1",
    button:
      "h-8 w-8 backdrop-blur-none text-light-900 hover:bg-black/5 hover:text-light-1000 active:scale-[0.97] dark:text-dark-900 dark:hover:bg-white/[0.06] dark:hover:text-dark-1000",
    open: "bg-black/[0.08] text-light-1000 dark:bg-white/[0.12] dark:text-dark-1000",
    menu: "bottom-full mb-3 bg-white/90 text-light-1000 ring-black/5 dark:bg-[#1c1c1e]/90 dark:text-dark-1000 dark:ring-white/10",
  },
} as const;

/** Theme and language buttons: beside the bottom island, in a corner, or inline. */
export function ThemeLanguageButtons({
  placement = "island",
}: {
  placement?: keyof typeof PLACEMENT;
}) {
  const styles = PLACEMENT[placement];
  const { resolvedTheme, setTheme } = useTheme();
  const { locale, setLocale, availableLocales } = useLocalisation();
  const isDark = resolvedTheme !== "light";
  const themeLabel = isDark ? t`Switch to light mode` : t`Switch to dark mode`;

  // The languages: a small menu of their own names, the current one ticked.
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node))
        setIsMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isMenuOpen]);

  return (
    <div className={styles.wrapper}>
      <button
        type="button"
        onClick={() => setTheme(isDark ? "light" : "dark")}
        aria-label={themeLabel}
        title={themeLabel}
        className={twMerge(BUTTON, styles.button)}
      >
        {isDark ? (
          <HiSun className="h-3.5 w-3.5" />
        ) : (
          <HiMoon className="h-3.5 w-3.5" />
        )}
      </button>
      <div ref={menuRef} className="relative">
        <button
          type="button"
          onClick={() => setIsMenuOpen((open) => !open)}
          aria-label={t`Language`}
          aria-haspopup="menu"
          aria-expanded={isMenuOpen}
          title={t`Language`}
          className={twMerge(BUTTON, styles.button, isMenuOpen && styles.open)}
        >
          <HiLanguage className="h-3.5 w-3.5" />
        </button>
        {isMenuOpen && (
          <div
            role="menu"
            aria-label={t`Language`}
            className={twMerge(
              "absolute right-0 z-50 w-44 animate-[card-modal-in_180ms_ease-out] rounded-column p-1 ring-1 shadow-float backdrop-blur-xl motion-reduce:animate-none",
              styles.menu,
            )}
          >
            {availableLocales.map((option) => {
              const isCurrent = option === locale;
              return (
                <button
                  key={option}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isCurrent}
                  onClick={() => {
                    void setLocale(option);
                    setIsMenuOpen(false);
                  }}
                  className={twMerge(
                    "flex w-full items-center justify-between rounded-block px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-black/5 dark:hover:bg-white/10",
                    isCurrent && "font-semibold",
                  )}
                >
                  {localeNames[option]}
                  {isCurrent && <HiCheck className="h-3.5 w-3.5 opacity-70" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
