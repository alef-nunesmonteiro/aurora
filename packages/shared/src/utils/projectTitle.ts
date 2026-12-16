/**
 * A card's project is the `[Project]` that starts its title:
 * "[Falcon] Revisar MR" belongs to Falcon. The title is the source of truth;
 * the board label of the same name only carries the project's colour.
 */

const PROJECT_PREFIX = /^\s*\[([^\]]+)\]\s*/u;

/** The project named at the start of a title, or null when there's none. */
export const projectOfTitle = (title: string) => {
  const name = PROJECT_PREFIX.exec(title)?.[1]?.trim();
  return name ? name : null;
};

/** The title without its `[Project]` prefix. */
export const taskOfTitle = (title: string) =>
  title.replace(PROJECT_PREFIX, "").trim();

/** Project names compare without case or surrounding spaces. */
export const isSameProject = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The title moved to another project: `[from] task` becomes `[to] task`.
 * A title of any other project comes back unchanged.
 */
export const renameTitleProject = (title: string, from: string, to: string) => {
  const project = projectOfTitle(title);
  if (!project || !isSameProject(project, from)) return title;
  return `[${to.trim()}] ${taskOfTitle(title)}`;
};
