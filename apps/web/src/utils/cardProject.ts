import { isSameProject, projectOfTitle } from "@kan/shared/utils";

interface ProjectLabel {
  name: string;
  colourCode: string | null;
}

/**
 * The label that is a card's project: the one named by the `[Project]` that
 * starts its title. A card without the prefix (written before the rule) falls
 * back to its first label.
 */
export const projectLabel = <L extends ProjectLabel>(card: {
  title: string;
  labels: L[];
}): L | undefined => {
  const name = projectOfTitle(card.title);
  if (!name) return card.labels[0];
  return card.labels.find((label) => isSameProject(label.name, name));
};

/** The colour of a card's project, as saved on its label. */
export const projectColour = (card: {
  title: string;
  labels: ProjectLabel[];
}) => projectLabel(card)?.colourCode ?? null;
