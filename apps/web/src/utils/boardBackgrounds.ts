import { t } from "@lingui/core/macro";

export type SkyPhase = "dawn" | "day" | "dusk" | "night";

/** Backdrops that shift with the time of day, like the default glow. */
export const DYNAMIC_BACKGROUNDS = [
  "sonoma",
  "mojave",
  "mars",
  "cosmos",
] as const;

/** Backdrops that stay the same all day. */
export const FIXED_BACKGROUNDS = [
  "night",
  "ocean",
  "forest",
  "plum",
  "sunset",
  "graphite",
  "sand",
] as const;

/** Pure gradients that flow slowly behind the board (components/SpaceScene). */
export const GRADIENT_BACKGROUNDS = [
  "nebula",
  "borealis",
  "drift",
  "silk",
  "iris",
  "lagoon",
  "ember",
  "prism",
  "ink",
  "satin",
  "tide",
  "halo",
] as const;

/** Layered folds of colour, in the spirit of macOS (components/WaveScene). */
export const WAVE_BACKGROUNDS = ["coast", "dune", "lilac", "midnight"] as const;

/** Every backdrop that moves on its own. */
export const ANIMATED_BACKGROUNDS = [
  ...GRADIENT_BACKGROUNDS,
  ...WAVE_BACKGROUNDS,
] as const;

export const BOARD_BACKGROUNDS = [
  ...DYNAMIC_BACKGROUNDS,
  ...FIXED_BACKGROUNDS,
  ...ANIMATED_BACKGROUNDS,
] as const;

export type DynamicBackground = (typeof DYNAMIC_BACKGROUNDS)[number];
export type FixedBackground = (typeof FIXED_BACKGROUNDS)[number];
export type GradientBackground = (typeof GRADIENT_BACKGROUNDS)[number];
export type WaveBackground = (typeof WAVE_BACKGROUNDS)[number];
export type AnimatedBackground = (typeof ANIMATED_BACKGROUNDS)[number];
export type BoardBackground = (typeof BOARD_BACKGROUNDS)[number];

/** A dark ground, a cool bloom up left and a warm one low right. */
const glow = (
  top: string,
  bottom: string,
  cool: string,
  warm: string,
  warmCore?: string,
) =>
  [
    `radial-gradient(78% 52% at 84% 92%, ${warmCore ? `${warmCore} 0%, ${warm} 32%` : `${warm} 0%`}, transparent 70%)`,
    `radial-gradient(52% 72% at 13% 40%, ${cool} 0%, transparent 72%)`,
    `linear-gradient(180deg, ${top} 0%, ${bottom} 100%)`,
  ].join(",");

/** The default: blue haze by day, warm at dusk. */
export const DEFAULT_GLOWS: Record<SkyPhase, string> = {
  dawn: glow("#0d1322", "#141b2e", "#4c5d8f", "#f2a577"),
  day: glow("#13223a", "#1d3150", "#5d82bb", "#f6d2ae"),
  dusk: glow("#0f141d", "#07080c", "#5c5f84", "#e59262", "#f7dcc6"),
  night: glow("#05070c", "#090c14", "#263252", "#4d3346"),
};

/**
 * Each phase of the dynamic backdrops. Palettes in the spirit of desktop
 * wallpapers: green hills, desert dunes, a rust planet, a starry sky.
 */
export const DYNAMIC_GLOWS: Record<
  DynamicBackground,
  Record<SkyPhase, string>
> = {
  sonoma: {
    dawn: glow("#0f1a14", "#1d2b22", "#5c7f6a", "#e8b07a"),
    day: glow("#1d3a2a", "#2e5a3c", "#7fb08a", "#d9c27a", "#f1e3b0"),
    dusk: glow("#14211a", "#0b120e", "#6e6a3c", "#e48a4f", "#f3c48e"),
    night: glow("#060b08", "#0c1610", "#2a4a3a", "#3a3320"),
  },
  mojave: {
    dawn: glow("#1a1410", "#2a1e16", "#6b5a7a", "#f0b27a"),
    day: glow("#3a2a1c", "#5a4028", "#c08a5a", "#f3d2a2", "#fbe9cc"),
    dusk: glow("#1c1218", "#0e0a0c", "#6a4a7a", "#e47a4a", "#f5b47e"),
    night: glow("#07060a", "#110c14", "#3a2a4a", "#4a2a1c"),
  },
  mars: {
    dawn: glow("#1a0d08", "#2a140c", "#7a3a2a", "#e0915a"),
    day: glow("#4a1e10", "#7a3418", "#c0603a", "#f0a46a", "#f8cf9e"),
    dusk: glow("#200c08", "#0e0604", "#6a2a3a", "#d4552a", "#f08a4e"),
    night: glow("#080404", "#120806", "#3a1a14", "#5a2410"),
  },
  cosmos: {
    dawn: glow("#0a0d1c", "#120f26", "#3a2f6a", "#6a3a6a"),
    day: glow("#0c1430", "#101a3a", "#2f4a8a", "#4a3a7a"),
    dusk: glow("#0d0a1c", "#08060f", "#5a2a6a", "#a0486a", "#d07a8a"),
    night: glow("#040510", "#070818", "#1a1f4a", "#2a1a3a"),
  },
};

/**
 * Kan Aurora: the default backdrop's blob colours per phase (design system
 * tokens aurora-<phase>-a/b/c), drifting over a near-black ground.
 */
export const AURORA_GROUND = "#05060a";
export const AURORA_BLOBS: Record<SkyPhase, [string, string, string]> = {
  dawn: ["#ff8a5c", "#ff4f7b", "#3d4bd9"],
  day: ["#1f7bff", "#16c6d9", "#7a5cff"],
  dusk: ["#ff6a1f", "#e0207a", "#4b1fb8"],
  night: ["#1b2f8f", "#0f6f86", "#43207a"],
};

/**
 * The live mesh behind the default Aurora, per phase: the blob colours
 * woven over the ground, so the gradient keeps its dark breathing room.
 */
export const AURORA_MESH: Record<SkyPhase, string[]> = Object.fromEntries(
  Object.entries(AURORA_BLOBS).map(([phase, [a, b, c]]) => [
    phase,
    [AURORA_GROUND, a, b, AURORA_GROUND, c],
  ]),
) as Record<SkyPhase, string[]>;

/**
 * The dynamic backdrops as live meshes, phase by phase. Each keeps the
 * colours of its haze (DYNAMIC_GLOWS): the dark ground woven through the
 * cool and warm lights, so the gradient keeps room to breathe.
 */
export const DYNAMIC_MESHES: Record<
  DynamicBackground,
  Record<SkyPhase, string[]>
> = {
  // Green hills: sage at dawn, meadow and wheat by day, gold at dusk.
  sonoma: {
    dawn: ["#0f1a14", "#5c7f6a", "#e8b07a", "#1d2b22", "#3e5a48"],
    day: ["#1d3a2a", "#7fb08a", "#d9c27a", "#2e5a3c", "#f1e3b0"],
    dusk: ["#0b120e", "#6e6a3c", "#e48a4f", "#14211a", "#f3c48e"],
    night: ["#060b08", "#2a4a3a", "#3a3320", "#0c1610", "#1f3a2e"],
  },
  // Desert dunes: lilac dawn, sand and cream by day, violet and ember dusk.
  mojave: {
    dawn: ["#1a1410", "#6b5a7a", "#f0b27a", "#2a1e16", "#a07060"],
    day: ["#3a2a1c", "#c08a5a", "#f3d2a2", "#5a4028", "#fbe9cc"],
    dusk: ["#0e0a0c", "#6a4a7a", "#e47a4a", "#1c1218", "#f5b47e"],
    night: ["#07060a", "#3a2a4a", "#4a2a1c", "#110c14", "#2a1f38"],
  },
  // A rust planet: copper at dawn, burnt orange by day, crimson dusk.
  mars: {
    dawn: ["#1a0d08", "#7a3a2a", "#e0915a", "#2a140c", "#a8553a"],
    day: ["#4a1e10", "#c0603a", "#f0a46a", "#7a3418", "#f8cf9e"],
    dusk: ["#0e0604", "#6a2a3a", "#d4552a", "#200c08", "#f08a4e"],
    night: ["#080404", "#3a1a14", "#5a2410", "#120806", "#2a100c"],
  },
  // A starry sky: violet and indigo, rose at dusk.
  cosmos: {
    dawn: ["#0a0d1c", "#3a2f6a", "#120f26", "#8a4a7a", "#1a2050"],
    day: ["#0c1430", "#2f4a8a", "#101a3a", "#5a4a9a", "#1d5a9a"],
    dusk: ["#0d0a1c", "#5a2a6a", "#08060f", "#b0507a", "#e08a8a"],
    night: ["#040510", "#1a1f4a", "#070818", "#2f1d4a", "#0f2a5a"],
  },
};

/** The live day-following mesh of a backdrop, if it has one. */
export const dayMeshPalettes = (
  value: BoardBackground | null | undefined,
): Record<SkyPhase, string[]> | null =>
  value === null || value === undefined
    ? AURORA_MESH
    : isDynamicBackground(value)
      ? DYNAMIC_MESHES[value]
      : null;

/** A still picture of the aurora, for the background picker. */
const auroraSwatch = ([a, b, c]: [string, string, string]) =>
  [
    `radial-gradient(70% 80% at 15% 15%, ${a} 0%, transparent 70%)`,
    `radial-gradient(60% 80% at 90% 20%, ${b} 0%, transparent 70%)`,
    `radial-gradient(70% 70% at 55% 110%, ${c} 0%, transparent 70%)`,
    `linear-gradient(${AURORA_GROUND}, ${AURORA_GROUND})`,
  ].join(",");

/** Fixed backdrops: vertical gradients, darkest at the top. */
export const BOARD_BACKGROUND_GRADIENTS: Record<FixedBackground, string> = {
  night: "linear-gradient(180deg, #05080f 0%, #1a2744 100%)",
  ocean: "linear-gradient(180deg, #082a63 0%, #1e6fd9 100%)",
  forest: "linear-gradient(180deg, #0b2a20 0%, #2f7d5b 100%)",
  plum: "linear-gradient(180deg, #1f0f33 0%, #6b3fa0 100%)",
  sunset: "linear-gradient(180deg, #2c2148 0%, #e0855c 100%)",
  graphite: "linear-gradient(180deg, #121316 0%, #34353b 100%)",
  sand: "linear-gradient(180deg, #8f7d63 0%, #e6dccb 100%)",
};

export const isBoardBackground = (
  value: string | null | undefined,
): value is BoardBackground =>
  !!value && (BOARD_BACKGROUNDS as readonly string[]).includes(value);

export const isFixedBackground = (
  value: string | null | undefined,
): value is FixedBackground =>
  !!value && (FIXED_BACKGROUNDS as readonly string[]).includes(value);

export const isDynamicBackground = (
  value: string | null | undefined,
): value is DynamicBackground =>
  !!value && (DYNAMIC_BACKGROUNDS as readonly string[]).includes(value);

export const isAnimatedBackground = (
  value: string | null | undefined,
): value is AnimatedBackground =>
  !!value && (ANIMATED_BACKGROUNDS as readonly string[]).includes(value);

export const isWaveBackground = (
  value: string | null | undefined,
): value is WaveBackground =>
  !!value && (WAVE_BACKGROUNDS as readonly string[]).includes(value);

/** A still swatch for the picker: dusk for the dynamic ones. */
export const backgroundPreview = (
  value: Exclude<BoardBackground, AnimatedBackground> | null,
) =>
  value === null
    ? auroraSwatch(AURORA_BLOBS.dusk)
    : isDynamicBackground(value)
      ? DYNAMIC_GLOWS[value].dusk
      : BOARD_BACKGROUND_GRADIENTS[value];

export const boardBackgroundLabel = (value: BoardBackground | null): string => {
  switch (value) {
    case null:
      return t`Aurora`;
    case "sonoma":
      return t`Hills`;
    case "mojave":
      return t`Desert`;
    case "mars":
      return t`Mars`;
    case "cosmos":
      return t`Cosmos`;
    case "night":
      return t`Night`;
    case "ocean":
      return t`Ocean`;
    case "forest":
      return t`Forest`;
    case "plum":
      return t`Plum`;
    case "sunset":
      return t`Sunset`;
    case "graphite":
      return t`Graphite`;
    case "sand":
      return t`Sand`;
    case "nebula":
      return t`Nebula`;
    case "borealis":
      return t`Borealis`;
    case "drift":
      return t`Drift`;
    case "silk":
      return t`Silk`;
    case "iris":
      return t`Iris`;
    case "lagoon":
      return t`Lagoon`;
    case "ember":
      return t`Ember`;
    case "prism":
      return t`Prism`;
    case "ink":
      return t`Ink`;
    case "satin":
      return t`Satin`;
    case "tide":
      return t`Tide`;
    case "halo":
      return t`Halo`;
    case "coast":
      return t`Coast`;
    case "dune":
      return t`Dune`;
    case "lilac":
      return t`Lilac`;
    case "midnight":
      return t`Midnight`;
  }
};
