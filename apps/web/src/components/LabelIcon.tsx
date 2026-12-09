import { toAppleHue } from "~/utils/projectHue";

/** A label's dot, in the Apple hue the label's cards glow in. */
const LabelIcon = ({ colourCode }: { colourCode: string | null }) => (
  <svg
    fill={toAppleHue(colourCode) ?? "#5e5ce6"}
    className="h-2 w-2"
    viewBox="0 0 6 6"
    aria-hidden="true"
  >
    <circle cx={3} cy={3} r={3} />
  </svg>
);

export default LabelIcon;
