/**
 * Kan Aurora's project hues: Apple's dark-mode system colours. A label keeps
 * whatever colour it was saved with; on screen it's shown as the nearest of
 * these, so every project glows in a hue that reads well on the dark cards.
 */
export const APPLE_HUES = [
  { name: "red", hex: "#ff453a" },
  { name: "orange", hex: "#ff9f0a" },
  { name: "yellow", hex: "#ffd60a" },
  { name: "green", hex: "#30d158" },
  { name: "mint", hex: "#63e6e2" },
  { name: "teal", hex: "#40c8e0" },
  { name: "cyan", hex: "#64d2ff" },
  { name: "blue", hex: "#0a84ff" },
  { name: "indigo", hex: "#5e5ce6" },
  { name: "purple", hex: "#bf5af2" },
  { name: "pink", hex: "#ff375f" },
  { name: "brown", hex: "#ac8e68" },
] as const;

const toRgb = (hex: string): [number, number, number] | null => {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!match?.[1]) return null;
  const value =
    match[1].length === 3
      ? match[1]
          .split("")
          .map((digit) => digit + digit)
          .join("")
      : match[1];
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
};

const cache = new Map<string, string>();

/** The Apple hue closest to a colour (weighted RGB distance). */
export const toAppleHue = (colour: string | null | undefined) => {
  if (!colour) return null;
  const cached = cache.get(colour);
  if (cached) return cached;
  const rgb = toRgb(colour);
  if (!rgb) return null;
  let best: string = APPLE_HUES[0].hex;
  let bestDistance = Infinity;
  for (const hue of APPLE_HUES) {
    const other = toRgb(hue.hex);
    if (!other) continue;
    // "Redmean" weighting: closer to how the eye judges colour difference.
    const mean = (rgb[0] + other[0]) / 2;
    const dr = rgb[0] - other[0];
    const dg = rgb[1] - other[1];
    const db = rgb[2] - other[2];
    const distance =
      (2 + mean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - mean) / 256) * db * db;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = hue.hex;
    }
  }
  cache.set(colour, best);
  return best;
};

/** A hue at an opacity, as #rrggbbaa. */
export const withAlpha = (hex: string, alpha: number) =>
  `${hex}${Math.round(Math.min(Math.max(alpha, 0), 1) * 255)
    .toString(16)
    .padStart(2, "0")}`;

/** The soft light a project's hue casts from a card's top-left corner. */
export const hueGlow = (hex: string) =>
  `radial-gradient(120% 140% at 0% 0%, ${hex}, transparent 70%)`;
