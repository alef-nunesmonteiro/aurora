import { useRouter } from "next/router";
import { createContext, useContext, useMemo } from "react";

/**
 * Where the workspace pages (boards, templates, members, settings) link to.
 * On their own they are pages; inside the workspace modal over a board, the
 * same links open the page in the modal instead (`?workspace=<path>`).
 */
export interface WorkspaceNav {
  href: (path: string) => string;
  isCurrent: (path: string) => boolean;
}

const WorkspaceNavContext = createContext<WorkspaceNav | null>(null);

export const WorkspaceNavProvider = WorkspaceNavContext.Provider;

export function useWorkspaceNav(): WorkspaceNav {
  const router = useRouter();
  const inModal = useContext(WorkspaceNavContext);
  const pathname = router.pathname;
  const asPage = useMemo<WorkspaceNav>(
    () => ({
      href: (path) => path,
      isCurrent: (path) => pathname.startsWith(path),
    }),
    [pathname],
  );
  return inModal ?? asPage;
}

/**
 * A workspace page from anywhere: over the board when on one (the
 * `?workspace=` modal), as its own page otherwise.
 */
export const workspaceHref = (asPath: string, path: string) => {
  const [base = "", search = ""] = asPath.split("?");
  if (!base.startsWith("/boards/")) return path;
  const params = new URLSearchParams(search);
  params.delete("cardId");
  params.set("workspace", path.replace(/^\//, ""));
  return `${base}?${params.toString()}`;
};
