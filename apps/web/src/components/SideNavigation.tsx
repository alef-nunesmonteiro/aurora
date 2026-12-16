import Link from "next/link";
import { useRouter } from "next/router";
import { Button } from "@headlessui/react";
import { t } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useState } from "react";
import {
  TbLayoutSidebarLeftCollapse,
  TbLayoutSidebarLeftExpand,
} from "react-icons/tb";

import type { KeyboardShortcut } from "~/providers/keyboard-shortcuts";
import boardsIconDark from "~/assets/boards-dark.json";
import boardsIconLight from "~/assets/boards-light.json";
import membersIconDark from "~/assets/members-dark.json";
import membersIconLight from "~/assets/members-light.json";
import settingsIconDark from "~/assets/settings-dark.json";
import settingsIconLight from "~/assets/settings-light.json";
import templatesIconDark from "~/assets/templates-dark.json";
import templatesIconLight from "~/assets/templates-light.json";
import ReactiveButton from "~/components/ReactiveButton";
import { StreakMascot } from "~/components/StreakMascot";
import UserMenu from "~/components/UserMenu";
import WhatsNew from "~/components/WhatsNew";
import WorkspaceMenu from "~/components/WorkspaceMenu";
import { useWorkspaceNav } from "~/components/workspaceNav";
import { useLogoLevel } from "~/utils/streakLevel";
import { twMerge } from "~/utils/twMerge";

interface SideNavigationProps {
  user: UserType;
  isLoading: boolean;
  onCloseSideNav?: () => void;
  /** "sheet": the floating menu opened from the board's bar, always expanded. */
  variant?: "sidebar" | "sheet";
}

interface UserType {
  displayName?: string | null | undefined;
  email?: string | null | undefined;
  image?: string | null | undefined;
}

export default function SideNavigation({
  user,
  isLoading,
  onCloseSideNav,
  variant = "sidebar",
}: SideNavigationProps) {
  const router = useRouter();
  const nav = useWorkspaceNav();
  const logoLevel = useLogoLevel();
  const [storedCollapsed, setIsCollapsed] = useState(false);
  const isSheet = variant === "sheet";
  const isCollapsed = isSheet ? false : storedCollapsed;
  const [isInitialised, setIsInitialised] = useState(false);

  useEffect(() => {
    const savedState = localStorage.getItem("kan_sidebar-collapsed");
    if (savedState !== null) {
      setIsCollapsed(Boolean(JSON.parse(savedState)));
    }
    setIsInitialised(true);
  }, []);

  useEffect(() => {
    if (isInitialised) {
      localStorage.setItem(
        "kan_sidebar-collapsed",
        JSON.stringify(isCollapsed),
      );
    }
  }, [isCollapsed, isInitialised]);

  const { resolvedTheme } = useTheme();

  const { i18n } = useLingui();

  const isDarkMode = resolvedTheme === "dark";

  const navigation: {
    name: string;
    href: string;
    icon: object;
    keyboardShortcut: KeyboardShortcut;
  }[] = useMemo(
    () => [
      {
        name: t`Boards`,
        href: "/boards",
        icon: isDarkMode ? boardsIconDark : boardsIconLight,
        keyboardShortcut: {
          type: "SEQUENCE",
          strokes: [{ key: "G" }, { key: "B" }],
          action: () => router.push(nav.href("/boards")),
          group: "NAVIGATION",
          description: t`Go to boards`,
        },
      },
      {
        name: t`Templates`,
        href: "/templates",
        icon: isDarkMode ? templatesIconDark : templatesIconLight,
        keyboardShortcut: {
          type: "SEQUENCE",
          strokes: [{ key: "G" }, { key: "T" }],
          action: () => router.push(nav.href("/templates")),
          group: "NAVIGATION",
          description: t`Go to templates`,
        },
      },
      {
        name: t`Members`,
        href: "/members",
        icon: isDarkMode ? membersIconDark : membersIconLight,
        keyboardShortcut: {
          type: "SEQUENCE",
          strokes: [{ key: "G" }, { key: "M" }],
          action: () => router.push(nav.href("/members")),
          group: "NAVIGATION",
          description: t`Go to members`,
        },
      },
      {
        name: t`Settings`,
        href: "/settings",
        icon: isDarkMode ? settingsIconDark : settingsIconLight,
        keyboardShortcut: {
          type: "SEQUENCE",
          strokes: [{ key: "G" }, { key: "S" }],
          action: () => router.push(nav.href("/settings")),
          group: "NAVIGATION",
          description: t`Go to settings`,
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isDarkMode, i18n.locale, nav],
  );

  const toggleCollapse = () => {
    setIsCollapsed(!isCollapsed);
  };

  return (
    <>
      <nav
        className={twMerge(
          isSheet
            ? "flex h-full w-full flex-col justify-between overflow-y-auto p-2"
            : "flex h-full w-64 flex-col justify-between border-r border-light-300 bg-light-100 p-3 md:border-r-0 md:py-0 md:pl-0 dark:border-dark-300 dark:bg-dark-100",
          isCollapsed && "md:w-auto",
        )}
      >
        <div>
          <div
            className={twMerge(
              "hidden h-[45px] items-center justify-between pb-3 md:flex",
              isSheet && "md:hidden",
            )}
          >
            {!isCollapsed && (
              <Link href="/boards" className="flex items-center gap-2 pl-1.5">
                <StreakMascot level={logoLevel} className="h-6 w-6 shrink-0" />
                <h1 className="text-[16px] font-bold tracking-tight text-neutral-900 dark:text-dark-1000">
                  Aurora.key
                </h1>
              </Link>
            )}
            <Button
              onClick={toggleCollapse}
              className={twMerge(
                "flex h-8 items-center justify-center rounded-md hover:bg-light-200 dark:hover:bg-dark-200",
                isCollapsed ? "w-full" : "w-8",
              )}
            >
              {isCollapsed ? (
                <TbLayoutSidebarLeftExpand
                  size={18}
                  className="text-light-900 dark:text-dark-900"
                />
              ) : (
                <TbLayoutSidebarLeftCollapse
                  size={18}
                  className="text-light-900 dark:text-dark-900"
                />
              )}
            </Button>
          </div>
          {!isSheet && (
            <div className="mx-1 mb-4 hidden w-auto border-b border-light-300 md:block dark:border-dark-400" />
          )}

          <WorkspaceMenu isCollapsed={isCollapsed} />
          <ul role="list" className="space-y-1">
            {/* Just the boards here: templates, members and settings live in
                the menu under your name, so the first screen stays simple. */}
            {navigation.slice(0, 1).map((item) => (
              <li key={item.name}>
                <ReactiveButton
                  href={nav.href(item.href)}
                  current={nav.isCurrent(item.href)}
                  name={item.name}
                  json={item.icon}
                  isCollapsed={isCollapsed}
                  onCloseSideNav={onCloseSideNav}
                  keyboardShortcut={item.keyboardShortcut}
                />
              </li>
            ))}
          </ul>
        </div>

        <div>
          <WhatsNew isCollapsed={isCollapsed} />
          <UserMenu
            displayName={user.displayName ?? undefined}
            email={user.email ?? "Email not provided?"}
            imageUrl={user.image ?? undefined}
            isLoading={isLoading}
            isCollapsed={isCollapsed}
            onCloseSideNav={onCloseSideNav}
          />
        </div>
      </nav>
    </>
  );
}
