import { twMerge } from "~/utils/twMerge";

/**
 * The app's name tucked into a corner: a faint white over the sky, it turns
 * to liquid chrome, light sweeping across it, when the pointer finds it.
 */
export function AuroraMark({
  className,
  solid = false,
}: {
  className?: string;
  /** In the text colour at rest, not a faint white (the sign-in screen). */
  solid?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={twMerge(
        "aurora-mark pointer-events-auto font-medium tracking-[-0.015em] select-none",
        solid && "aurora-mark-solid",
        className,
      )}
    >
      Aurora
    </span>
  );
}
