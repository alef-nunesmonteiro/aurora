import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useEffect, useMemo, useRef, useState } from "react";
import { HiXMark } from "react-icons/hi2";

import { useGetUser } from "@kan/api-client/hooks";
import { authClient } from "@kan/auth/client";

import type { WorkspaceNav } from "~/components/workspaceNav";
import { SettingsLayout } from "~/components/SettingsLayout";
import SideNavigation from "~/components/SideNavigation";
import { WorkspaceNavProvider } from "~/components/workspaceNav";
import BoardsView from "~/views/boards";
import MembersView from "~/views/members";
import AccountSettings from "~/views/settings/AccountSettings";
import ApiSettings from "~/views/settings/ApiSettings";
import BillingSettings from "~/views/settings/BillingSettings";
import ConnectionsSettings from "~/views/settings/ConnectionsSettings";
import IntegrationsSettings from "~/views/settings/IntegrationsSettings";
import PermissionsSettings from "~/views/settings/PermissionsSettings";
import WebhookSettings from "~/views/settings/WebhookSettings";
import WorkspaceSettings from "~/views/settings/WorkspaceSettings";

/** How long the modal takes to fade in or out. */
const FADE_MS = 200;

const SETTINGS_TABS: Record<string, () => React.ReactElement> = {
  account: () => <AccountSettings />,
  connections: () => <ConnectionsSettings />,
  workspace: () => <WorkspaceSettings />,
  permissions: () => <PermissionsSettings />,
  billing: () => <BillingSettings />,
  api: () => <ApiSettings />,
  webhooks: () => <WebhookSettings />,
  integrations: () => <IntegrationsSettings />,
};

/** The page the modal shows, from `?workspace=<page>`. */
function WorkspacePage({ page, isOpen }: { page: string; isOpen: boolean }) {
  if (page === "templates")
    return <BoardsView isTemplate shortcutEnabled={isOpen} />;
  if (page === "members") return <MembersView />;
  if (page.startsWith("settings")) {
    const tab = page.split("/")[1] ?? "account";
    const render = SETTINGS_TABS[tab] ?? SETTINGS_TABS.account;
    return (
      <SettingsLayout currentTab={SETTINGS_TABS[tab] ? tab : "account"}>
        {render?.()}
      </SettingsLayout>
    );
  }
  return <BoardsView shortcutEnabled={isOpen} />;
}

/**
 * The workspace (boards, templates, members, settings) as a large modal over
 * the board the person is on, so they never leave it for a page of its own.
 * Opened with `?workspace=<page>` on the board's URL; it closes back to the
 * board with Esc, the close button, a click outside, or the island.
 */
export default function WorkspaceModal({ boardName }: { boardName?: string }) {
  const router = useRouter();
  const page =
    typeof router.query.workspace === "string" ? router.query.workspace : null;

  // Kept mounted while it fades out, so it can leave as softly as it came.
  const [shownPage, setShownPage] = useState(page);
  const [isVisible, setIsVisible] = useState(false);
  useEffect(() => {
    if (page) {
      setShownPage(page);
      const frame = requestAnimationFrame(() => setIsVisible(true));
      return () => cancelAnimationFrame(frame);
    }
    setIsVisible(false);
    const timer = setTimeout(() => setShownPage(null), FADE_MS);
    return () => clearTimeout(timer);
  }, [page]);

  const close = () => {
    const { workspace: _workspace, ...query } = router.query;
    void router.push({ pathname: router.pathname, query }, undefined, {
      shallow: true,
      scroll: false,
    });
  };

  const nav = useMemo<WorkspaceNav>(
    () => ({
      href: (path) => {
        const [base, search = ""] = router.asPath.split("?");
        const params = new URLSearchParams(search);
        params.delete("cardId");
        params.set("workspace", path.replace(/^\//, ""));
        return `${base}?${params.toString()}`;
      },
      isCurrent: (path) => !!page && page.startsWith(path.replace(/^\//, "")),
    }),
    [router.asPath, page],
  );

  // Esc closes it, unless a dialog opened from inside it (a form) is up.
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!page) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (
        document.querySelector(
          "[role='dialog'][aria-modal='true']:not([data-workspace-modal])",
        )
      )
        return;
      close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  // A press anywhere outside it closes it, the island above it included.
  // Dialogs and menus it opens live in portals, so a press there stays.
  useEffect(() => {
    if (!page) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target || panelRef.current?.contains(target)) return;
      if (
        target.closest(
          "#headlessui-portal-root, [data-headlessui-portal], [role='dialog'], [role='menu'], [role='listbox']",
        )
      )
        return;
      if (
        document.querySelector(
          "[role='dialog'][aria-modal='true']:not([data-workspace-modal])",
        )
      )
        return;
      close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () =>
      document.removeEventListener("pointerdown", onPointerDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  // The island's buttons build their address from this one, which still has
  // `workspace` in it: when anything else in the address changes, close.
  const { workspace: _page, ...rest } = router.query;
  const others = JSON.stringify(rest);
  const othersAtOpen = useRef<string | null>(null);
  useEffect(() => {
    if (!page) {
      othersAtOpen.current = null;
      return;
    }
    if (othersAtOpen.current === null) othersAtOpen.current = others;
    else if (othersAtOpen.current !== others) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, others]);

  // Focus goes into the modal when it opens, and back where it was after.
  useEffect(() => {
    if (!page) return;
    const before = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });
    return () => before?.focus({ preventScroll: true });
  }, [page]);

  const { data: session, isPending: sessionLoading } = authClient.useSession();
  const { data: user, isLoading: userLoading } = useGetUser({
    query: { enabled: !!session?.user, select: (res) => res.data },
  });

  if (!shownPage) return null;

  const backLabel = boardName ? t`Back to ${boardName}` : t`Back to the board`;

  return (
    <WorkspaceNavProvider value={nav}>
      {/* Below the island (z-40), so the island stays in reach. */}
      <div
        className={
          "fixed inset-0 z-[38] flex items-center justify-center px-4 pt-[calc(var(--titlebar-height,0px)+0.75rem)] pb-16 transition-opacity duration-200 ease-out motion-reduce:transition-none " +
          (isVisible ? "opacity-100" : "pointer-events-none opacity-0")
        }
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-black/55"
        />
        <div
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={t`Workspace`}
          data-workspace-modal
          className={
            "follows-theme glass-panel relative flex h-[min(640px,100%)] w-[min(960px,100%)] overflow-hidden rounded-panel transition-transform duration-200 ease-out motion-reduce:transition-none " +
            (isVisible ? "translate-y-0" : "translate-y-2")
          }
        >
          <div className="w-[200px] shrink-0 border-r border-dark-1000/10">
            <SideNavigation
              variant="sheet"
              user={{
                displayName: user?.name ?? session?.user.name,
                email: user?.email ?? session?.user.email ?? "",
                image: user?.image ?? undefined,
              }}
              isLoading={sessionLoading || userLoading}
            />
          </div>
          <div className="relative min-w-0 flex-1 overflow-y-auto [&>*]:min-h-full">
            <WorkspacePage page={shownPage} isOpen={!!page} />
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={backLabel}
            title={backLabel}
            className="absolute top-3 right-3 z-10 grid h-8 w-8 place-items-center rounded-full bg-dark-1000/[0.08] text-dark-900 transition-colors hover:bg-dark-1000/[0.14] hover:text-dark-1000"
          >
            <HiXMark className="h-4 w-4" />
          </button>
        </div>
      </div>
    </WorkspaceNavProvider>
  );
}
