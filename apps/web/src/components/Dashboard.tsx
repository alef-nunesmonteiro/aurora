import { useRouter } from "next/navigation";
import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  TbLayoutSidebarLeftCollapse,
  TbLayoutSidebarLeftExpand,
  TbLayoutSidebarRightCollapse,
  TbLayoutSidebarRightExpand,
} from "react-icons/tb";

import {
  getGetWorkspacesQueryKey,
  useCreateWorkspace,
  useGetUser,
} from "@kan/api-client/hooks";
import { authClient } from "@kan/auth/client";
import { env } from "@kan/shared/env";

import { useClickOutside } from "~/hooks/useClickOutside";
import { useModal } from "~/providers/modal";
import { useWorkspace, WorkspaceProvider } from "~/providers/workspace";
import { twMerge } from "~/utils/twMerge";
import { ChangePasswordFormConfirmation } from "~/views/settings/components/ChangePasswordConfirmation";
import { AssistantPanel, AssistantSpace } from "./assistant/AssistantPanel";
import Button from "./Button";
import Modal from "./modal";
import SideNavigation from "./SideNavigation";
import { UpdateToast } from "./update/AppUpdate";

interface DashboardProps {
  children: React.ReactNode;
  rightPanel?: React.ReactNode;
  hasRightPanel?: boolean;
  /** No sidebar: the page opens the navigation from its own bar instead. */
  hideSideNav?: boolean;
}

interface AppMenuContextValue {
  /** True when the page owns the menu button (the sidebar is hidden). */
  isAvailable: boolean;
  isOpen: boolean;
  toggle: () => void;
  buttonRef: React.RefObject<HTMLButtonElement | null>;
}

const AppMenuContext = createContext<AppMenuContextValue>({
  isAvailable: false,
  isOpen: false,
  toggle: () => undefined,
  buttonRef: { current: null },
});

/** The app navigation as a floating menu, for pages without the sidebar. */
export const useAppMenu = () => useContext(AppMenuContext);

export function getDashboardLayout(
  page: React.ReactElement,
  rightPanel?: React.ReactNode,
  hasRightPanel = false,
  hideSideNav = false,
) {
  return (
    <WorkspaceProvider>
      <Dashboard
        rightPanel={rightPanel}
        hasRightPanel={hasRightPanel}
        hideSideNav={hideSideNav}
      >
        {page}
      </Dashboard>
    </WorkspaceProvider>
  );
}

export default function Dashboard({
  children,
  rightPanel,
  hasRightPanel = false,
  hideSideNav = false,
}: DashboardProps) {
  const { resolvedTheme } = useTheme();
  const { openModal, closeModal, modalContentType } = useModal();
  const { availableWorkspaces, hasLoaded, switchWorkspace } = useWorkspace();
  const queryClient = useQueryClient();
  // A new account gets its first workspace without being asked: what a
  // workspace is can wait until a second one is needed.
  const createFirstWorkspace = useCreateWorkspace({
    mutation: {
      onSuccess: ({ data: created }) => {
        void queryClient.invalidateQueries({
          queryKey: getGetWorkspacesQueryKey(),
        });
        switchWorkspace({
          publicId: created.publicId,
          name: created.name,
          description: created.description,
          slug: created.slug,
          plan: created.plan,
          cardPrefix: created.cardPrefix,
          role: "admin",
          weekStartDay: 1,
        });
      },
      onError: () => openModal("NEW_WORKSPACE", undefined, undefined, false),
    },
  });
  const router = useRouter();

  const { data: session, isPending: sessionLoading } = authClient.useSession();
  const { data: user, isLoading: userLoading } = useGetUser({
    query: { enabled: !!session?.user, select: (res) => res.data },
  });

  const [isSideNavOpen, setIsSideNavOpen] = useState(false);
  const [isRightPanelOpen, setIsRightPanelOpen] = useState(false);

  const sideNavRef = useRef<HTMLDivElement>(null);
  const rightPanelRef = useRef<HTMLDivElement>(null);
  const sideNavButtonRef = useRef<HTMLButtonElement>(null);
  const rightPanelButtonRef = useRef<HTMLButtonElement>(null);

  const toggleSideNav = () => {
    setIsSideNavOpen(!isSideNavOpen);
    if (!isSideNavOpen) {
      setIsRightPanelOpen(false);
    }
  };

  const closeSideNav = () => {
    setIsSideNavOpen(false);
  };

  // The floating menu closes with Esc, like the panels.
  useEffect(() => {
    if (!hideSideNav || !isSideNavOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsSideNavOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hideSideNav, isSideNavOpen]);

  const toggleRightPanel = () => {
    setIsRightPanelOpen(!isRightPanelOpen);
    if (!isRightPanelOpen) {
      setIsSideNavOpen(false);
    }
  };

  useClickOutside(sideNavRef, (event) => {
    if (sideNavButtonRef.current?.contains(event.target as Node)) {
      return;
    }
    if (isSideNavOpen) {
      setIsSideNavOpen(false);
    }
  });

  useClickOutside(rightPanelRef, (event) => {
    if (rightPanelButtonRef.current?.contains(event.target as Node)) {
      return;
    }
    if (isRightPanelOpen) {
      setIsRightPanelOpen(false);
    }
  });

  // Router changes re-run this before a newly created workspace is in the list, so only prompt once.
  const hasPromptedForWorkspace = useRef(false);
  useEffect(() => {
    if (
      hasLoaded &&
      availableWorkspaces.length === 0 &&
      !hasPromptedForWorkspace.current
    ) {
      hasPromptedForWorkspace.current = true;
      if (env("NEXT_PUBLIC_KAN_ENV") === "cloud") {
        router.push(
          `/onboarding/select-plan?returnUrl=${encodeURIComponent(window.location.pathname)}`,
        );
      } else {
        createFirstWorkspace.mutate({ data: { name: t`My space` } });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLoaded, availableWorkspaces.length, openModal, router]);

  useEffect(() => {
    const isCredentialsEnabled =
      env("NEXT_PUBLIC_ALLOW_CREDENTIALS")?.toLowerCase() === "true";

    if (
      !userLoading &&
      user &&
      isCredentialsEnabled &&
      user.hasMagicLinkAccount &&
      !user.hasPassword &&
      !sessionStorage.getItem("set_password_prompted")
    ) {
      sessionStorage.setItem("set_password_prompted", "1");
      openModal("SET_PASSWORD_PROMPT");
    }
  }, [user, userLoading, openModal]);

  const isDarkMode = resolvedTheme === "dark";

  return (
    <>
      <style jsx global>{`
        html {
          height: 100vh;
          overflow: hidden;
          min-width: 320px;
          background-color: ${!isDarkMode ? "var(--color-light-100)" : "var(--color-dark-100)"};
        }
      `}</style>
      <AppMenuContext.Provider
        value={{
          isAvailable: hideSideNav,
          isOpen: isSideNavOpen,
          toggle: toggleSideNav,
          buttonRef: sideNavButtonRef,
        }}
      >
        <div
          className={twMerge(
            "relative flex h-screen flex-col bg-light-50 md:bg-light-100 md:p-3 md:pt-[calc(var(--titlebar-height,0px)+0.75rem)] dark:bg-dark-50 md:dark:bg-dark-100",
            // The board floats on the sky: no ground of its own.
            hideSideNav &&
              "isolate bg-transparent md:bg-transparent md:p-0 dark:bg-transparent md:dark:bg-transparent",
          )}
        >
          {/* Mobile Header */}
          <div className="flex h-12 items-center justify-between border-b border-light-300 bg-light-50 px-3 md:hidden dark:border-dark-300 dark:bg-dark-50">
            <button
              ref={hideSideNav ? undefined : sideNavButtonRef}
              onClick={toggleSideNav}
              hidden={hideSideNav}
              className="rounded-sm p-1.5 transition-all hover:bg-light-200 dark:hover:bg-dark-100"
            >
              {isSideNavOpen ? (
                <TbLayoutSidebarLeftCollapse
                  size={20}
                  className="text-light-900 dark:text-dark-900"
                />
              ) : (
                <TbLayoutSidebarLeftExpand
                  size={20}
                  className="text-light-900 dark:text-dark-900"
                />
              )}
            </button>

            {hasRightPanel && (
              <button
                ref={rightPanelButtonRef}
                onClick={toggleRightPanel}
                className="rounded-sm p-1.5 transition-all hover:bg-light-200 dark:hover:bg-dark-100"
              >
                {isRightPanelOpen ? (
                  <TbLayoutSidebarRightCollapse
                    size={20}
                    className="text-light-900 dark:text-dark-900"
                  />
                ) : (
                  <TbLayoutSidebarRightExpand
                    size={20}
                    className="text-light-900 dark:text-dark-900"
                  />
                )}
              </button>
            )}
          </div>

          <div className="flex h-[calc(100dvh-4.5rem)] min-h-0 w-full md:h-[calc(100dvh-1.5rem-var(--titlebar-height,0px))]">
            {hideSideNav ? (
              <div
                ref={sideNavRef}
                aria-hidden={!isSideNavOpen}
                className={`fixed bottom-[4.25rem] left-1/2 z-50 h-[min(34rem,calc(100dvh-7rem))] w-72 -translate-x-1/2 overflow-hidden rounded-panel surface-solid shadow-float transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${isSideNavOpen ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none translate-y-2 scale-[0.97] opacity-0"}`}
              >
                {isSideNavOpen && (
                  <SideNavigation
                    variant="sheet"
                    user={{
                      displayName: user?.name ?? session?.user.name,
                      email: user?.email ?? session?.user.email ?? "",
                      image: user?.image ?? undefined,
                    }}
                    isLoading={sessionLoading || userLoading}
                    onCloseSideNav={closeSideNav}
                  />
                )}
              </div>
            ) : (
              <div
                ref={sideNavRef}
                className={`fixed top-12 z-40 h-[calc(100dvh-3rem)] w-[calc(100vw-1.5rem)] transform transition-transform duration-300 ease-in-out md:relative md:top-0 md:h-full md:w-auto md:translate-x-0 ${isSideNavOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"} `}
              >
                <SideNavigation
                  user={{
                    displayName: user?.name ?? session?.user.name,
                    email: user?.email ?? session?.user.email ?? "",
                    image: user?.image ?? undefined,
                  }}
                  isLoading={sessionLoading || userLoading}
                  onCloseSideNav={closeSideNav}
                />
              </div>
            )}

            <div
              className={twMerge(
                "relative h-full min-h-0 w-full min-w-0 flex-1 overflow-hidden md:rounded-lg md:border md:border-light-300 md:bg-light-50 md:dark:border-dark-300 md:dark:bg-dark-50",
                hideSideNav &&
                  "md:rounded-none md:border-0 md:bg-transparent md:dark:bg-transparent",
              )}
            >
              <div className="relative flex h-full min-h-0 w-full overflow-hidden">
                <div className="h-full w-full overflow-y-auto">{children}</div>

                {/* Mobile Right Panel */}
                {hasRightPanel && rightPanel && (
                  <div
                    ref={rightPanelRef}
                    className={`fixed top-12 right-0 z-40 h-[calc(100dvh-3rem)] w-80 transform border-l border-light-300 bg-light-200 transition-transform duration-300 ease-in-out md:hidden dark:border-dark-300 dark:bg-dark-100 ${
                      isRightPanelOpen ? "translate-x-0" : "translate-x-full"
                    }`}
                  >
                    <div className="h-full">{rightPanel}</div>
                  </div>
                )}

                {/* Desktop Right Panel */}
                {hasRightPanel && rightPanel && (
                  <div className="hidden md:block">{rightPanel}</div>
                )}
              </div>
            </div>

            {/* The assistant's room: the page shrinks beside it. Only on a
                board, where its cards and day are what it talks about. */}
            {session?.user && hideSideNav && <AssistantSpace />}
          </div>
        </div>
      </AppMenuContext.Provider>

      {/* On a board only (the one page without the side nav): the handle on
          the right edge and its panel. The boards list has nothing for it. */}
      {session?.user && hideSideNav && <AssistantPanel onBoard />}
      {session?.user && <UpdateToast />}

      <Modal
        modalSize="sm"
        isVisible={modalContentType === "SET_PASSWORD_PROMPT"}
      >
        {user?.hasPassword ? (
          <div className="p-5">
            <h2 className="pb-4 text-base font-medium dark:text-white">{t`Password already set`}</h2>
            <p className="mb-6 text-sm text-light-900">
              {t`Your account already has a password. You can change it from your account settings.`}
            </p>
            <Button
              variant="secondary"
              onClick={closeModal}
              fullWidth
              size="lg"
            >
              {t`Close`}
            </Button>
          </div>
        ) : (
          <ChangePasswordFormConfirmation hasPassword={false} />
        )}
      </Modal>
    </>
  );
}
