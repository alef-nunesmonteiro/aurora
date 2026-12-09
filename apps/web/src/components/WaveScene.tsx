import { useId } from "react";

import type { WaveBackground } from "~/utils/boardBackgrounds";

/*
 * Layered folds of colour in the spirit of macOS desktops: bands with wavy
 * crests stacked from the far sky to the deep ground, each casting a soft
 * shadow on the one behind. Each band slides sideways at its own pace
 * (parallax) and breathes up and down a little.
 *
 * Every band is its own layer with a still SVG inside; only the layer's
 * transform animates, so the browser never repaints the gradients. The
 * crest repeats every half of the layer's width, so sliding by half loops
 * without a seam. `space-anim` stops it all when paused or under reduced
 * motion.
 */

const WIDTH = 3200;
const HEIGHT = 1000;
const PERIOD = WIDTH / 2;

type Fill = [string, string];

interface Wave {
  /** Height of the crest line, from the top, as a share of the scene. */
  base: number;
  /** Sine components: amplitude (px of 1000), harmonic, phase. */
  waves: [number, number, number][];
  /** Fill gradient, left to right. */
  colors: Fill;
  /** Seconds to slide one period; negative slides the other way. */
  slide: number;
  /** Seconds per breath up and down. */
  bob: number;
}

interface Palette {
  sky: string;
  bands: Wave[];
}

/** A closed band whose crest repeats every PERIOD, filled to the bottom. */
const bandPath = ({ base, waves }: Wave) => {
  const points: string[] = [];
  for (let x = 0; x <= WIDTH; x += 20) {
    const y =
      base * HEIGHT +
      waves.reduce(
        (sum, [amplitude, harmonic, phase]) =>
          sum +
          amplitude * Math.sin((2 * Math.PI * harmonic * x) / PERIOD + phase),
        0,
      );
    points.push(`${x} ${y.toFixed(1)}`);
  }
  return `M0 ${HEIGHT} L${points.join(" L")} L${WIDTH} ${HEIGHT} Z`;
};

// Crest shapes shared by the palettes, back to front: long swells far
// away, livelier folds up close.
const CRESTS: Pick<Wave, "base" | "waves" | "slide" | "bob">[] = [
  {
    base: 0.2,
    waves: [
      [46, 1, 0.4],
      [18, 3, 1.9],
    ],
    slide: 260,
    bob: 30,
  },
  {
    base: 0.3,
    waves: [
      [40, 1, 2.2],
      [14, 2, 0.3],
    ],
    slide: -210,
    bob: 26,
  },
  {
    base: 0.39,
    waves: [
      [62, 1, 1.1],
      [20, 3, 2.8],
    ],
    slide: 180,
    bob: 22,
  },
  {
    base: 0.5,
    waves: [
      [70, 1, 3.4],
      [24, 2, 1.2],
    ],
    slide: -150,
    bob: 24,
  },
  {
    base: 0.62,
    waves: [
      [58, 1, 0.9],
      [22, 3, 0.2],
    ],
    slide: 130,
    bob: 20,
  },
  {
    base: 0.74,
    waves: [
      [40, 1, 2.6],
      [16, 2, 2.1],
    ],
    slide: -110,
    bob: 28,
  },
];

/** One fill per crest, back to front; extra crests reuse the first fill. */
const palette = (sky: string, fills: [Fill, ...Fill[]]): Palette => ({
  sky,
  bands: CRESTS.map((crest, index) => ({
    ...crest,
    colors: fills[index] ?? fills[0],
  })),
});

const PALETTES: Record<WaveBackground, Palette> = {
  // Clear sky over a bright ribbon, coral and magenta folds, a navy shore.
  coast: palette(
    "linear-gradient(180deg, #5db8f5 0%, #2f7fd0 55%, #1d5aa8 100%)",
    [
      ["#3d8fe0", "#2c6cc0"],
      ["#f4f7ff", "#ffd27a"],
      ["#ff8a5c", "#ff5a4f"],
      ["#ff3a5c", "#d6206a"],
      ["#9a2470", "#3a2f7a"],
      ["#1f3f78", "#142f62"],
    ],
  ),
  // Peach sky, amber and orange dunes, crimson, a violet dusk below.
  dune: palette(
    "linear-gradient(180deg, #ffc9a0 0%, #ff9a72 60%, #f07a5c 100%)",
    [
      ["#ffd9ab", "#ffbe7a"],
      ["#fff1dc", "#ffcf8a"],
      ["#ff9a5a", "#ff7445"],
      ["#f0533f", "#c93a52"],
      ["#8a2a6a", "#4a2a72"],
      ["#2a1f4a", "#1c1638"],
    ],
  ),
  // Lavender sky, pink and violet folds, deep indigo below.
  lilac: palette(
    "linear-gradient(180deg, #a898ff 0%, #7a68f0 60%, #5c4ad8 100%)",
    [
      ["#c4b4ff", "#a68cff"],
      ["#fbeaff", "#ffc4e4"],
      ["#ff9ad1", "#ff74b4"],
      ["#d659b0", "#9a45c8"],
      ["#5a35b0", "#352a88"],
      ["#221c5c", "#171340"],
    ],
  ),
  // Indigo night with one glowing ribbon of cyan and violet.
  midnight: palette(
    "linear-gradient(180deg, #1c2656 0%, #121a3c 60%, #0d1430 100%)",
    [
      ["#2a3f8a", "#22337a"],
      ["#5ae0ff", "#9a7cff"],
      ["#5a35b8", "#3d2a8a"],
      ["#2a6f9a", "#1c4f78"],
      ["#152a58", "#101e44"],
      ["#080c22", "#060918"],
    ],
  ),
};

function Band({ wave, index }: { wave: Wave; index: number }) {
  const id = useId();
  const gradientId = `${id}-fill`;
  const shadowId = `${id}-shadow`;
  const shadeId = `${id}-shade`;
  const path = bandPath(wave);
  const crest = wave.base * HEIGHT;

  return (
    // Breathes up and down...
    <div
      className="space-anim absolute inset-0 will-change-transform"
      style={{
        animation: `wave-bob ${wave.bob}s ease-in-out ${-index * 3}s infinite`,
      }}
    >
      {/* ...while sliding sideways, one crest period per loop. */}
      <div
        className="space-anim absolute inset-y-0 left-0 w-[200%] will-change-transform"
        style={{
          animation: `wave-slide ${Math.abs(wave.slide)}s linear infinite`,
          animationDirection: wave.slide < 0 ? "reverse" : "normal",
        }}
      >
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0.4">
              <stop offset="0" stopColor={wave.colors[0]} />
              <stop offset="1" stopColor={wave.colors[1]} />
            </linearGradient>
            {/* Light catches the crest and fades into shade below it, so
                each fold reads as a rounded ribbon rather than a flat cut. */}
            <linearGradient
              id={shadeId}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1={crest - 90}
              x2="0"
              y2={crest + 260}
            >
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.32" />
              <stop offset="0.3" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="1" stopColor="#0a0a28" stopOpacity="0.35" />
            </linearGradient>
            <filter id={shadowId} x="-5%" y="-20%" width="110%" height="140%">
              <feGaussianBlur stdDeviation="16" />
            </filter>
          </defs>
          {/* A soft shadow just above the crest, cast on the band behind. */}
          <path
            d={path}
            fill="rgba(10, 10, 40, 0.3)"
            transform="translate(0 -14)"
            filter={`url(#${shadowId})`}
          />
          <path d={path} fill={`url(#${gradientId})`} />
          <path d={path} fill={`url(#${shadeId})`} />
        </svg>
      </div>
    </div>
  );
}

export default function WaveScene({ scene }: { scene: WaveBackground }) {
  const { sky, bands } = PALETTES[scene];
  return (
    <div className="absolute inset-0" style={{ backgroundImage: sky }}>
      {/* Tilted and oversized, so the folds run diagonally like a ridge. */}
      <div className="absolute -inset-[25%] -rotate-[9deg]">
        {bands.map((wave, index) => (
          <Band key={index} wave={wave} index={index} />
        ))}
      </div>
    </div>
  );
}
