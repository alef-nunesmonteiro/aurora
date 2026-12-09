/**
 * Boards can require card titles to follow a pattern (a regular expression),
 * so no card is vague. The hint is the same pattern in words.
 */

export const TITLE_PATTERN_MAX_LENGTH = 500;

const compile = (pattern: string) => new RegExp(pattern, "u");

export const isValidTitlePattern = (pattern: string) => {
  if (pattern.length > TITLE_PATTERN_MAX_LENGTH) return false;
  try {
    compile(pattern);
    return true;
  } catch {
    return false;
  }
};

/** True when there's no pattern, or the title matches it. */
export const matchesTitlePattern = (
  title: string,
  pattern: string | null | undefined,
) => !pattern || compile(pattern).test(title);

export const titlePatternMessage = (rule: {
  titlePattern: string;
  titlePatternHint: string | null;
}) =>
  `The title doesn't follow this board's pattern. Expected: ${
    rule.titlePatternHint ?? rule.titlePattern
  }` + (rule.titlePatternHint ? ` (pattern ${rule.titlePattern})` : "");
