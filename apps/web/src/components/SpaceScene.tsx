import type { PaperShaderElement } from "@paper-design/shaders-react";
import type { CSSProperties, ReactNode } from "react";
import { MeshGradient, Warp } from "@paper-design/shaders-react";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import type {
  AnimatedBackground,
  GradientBackground,
  SkyPhase,
} from "~/utils/boardBackgrounds";
import { isWaveBackground } from "~/utils/boardBackgrounds";
import { twMerge } from "~/utils/twMerge";
import WaveScene from "./WaveScene";

/*
 * Animated backdrops made of nothing but gradient: mesh gradients and warped
 * colour fields drawn on the GPU (Paper Shaders), in the spirit of Apple's
 * wallpapers. No shapes, no drawings; light flows like ink in water.
 *
 * Every motion is slow, so it reads as ambient. Shaders stop drawing when the
 * scene is paused, when the tab is hidden or the scene is off screen, and
 * under prefers-reduced-motion; the CSS star layers stop via `space-anim`.
 *
 * Sizes are relative to the scene, so the same scene fills the board and the
 * small swatch in the picker.
 */

const PausedContext = createContext(false);

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
const subscribeReducedMotion = (onChange: () => void) => {
  const query = window.matchMedia(reducedMotionQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const usePrefersReducedMotion = () =>
  useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(reducedMotionQuery).matches,
    () => false,
  );

/** A shader's speed, or 0 while the scene is paused. */
const useSpeed = (speed: number) => (useContext(PausedContext) ? 0 : speed);

// Every motion here is slow, so 30 frames a second look like the 60 the
// shader would draw on its own, for about half the work: at 60 the sky alone
// kept a CPU core busy on an idle window. Frames follow the screen's refresh
// (every other one at 60 Hz), so they come at even intervals; a timer at a
// rate that doesn't divide the refresh made the motion judder.
const FRAME_MS = 1000 / 30;

/**
 * Drives a shader at about 30 frames a second: the shader itself is given
 * speed 0, so its own loop stays off, and this one moves its clock on, on
 * every refresh that is at least FRAME_MS after the last frame drawn.
 * requestAnimationFrame stops by itself while the page is hidden.
 */
const useShaderClock = (speed: number) => {
  const ref = useRef<PaperShaderElement>(null);
  useEffect(() => {
    if (!speed) return;
    let last = performance.now();
    let id = requestAnimationFrame(function tick(now) {
      // A little slack, so a refresh that lands just early isn't skipped.
      if (now - last >= FRAME_MS - 4) {
        const mount = ref.current?.paperShaderMount;
        mount?.setFrame(mount.getCurrentFrame() + (now - last) * speed);
        last = now;
      }
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [speed]);
  return ref;
};

// Smooth fields need few pixels; this keeps full-screen scenes light.
const MAX_PIXELS = 1280 * 800;

const fill: CSSProperties = { position: "absolute", inset: 0 };

/** A flowing field of colour. */
const Mesh = ({
  colors,
  distortion,
  swirl,
  speed,
  rotation = 0,
}: {
  colors: string[];
  distortion: number;
  swirl: number;
  speed: number;
  rotation?: number;
}) => (
  <MeshGradient
    ref={useShaderClock(useSpeed(speed))}
    style={fill}
    colors={colors}
    distortion={distortion}
    swirl={swirl}
    rotation={rotation}
    speed={0}
    maxPixelCount={MAX_PIXELS}
  />
);

/** Colour folded and twisted on itself, like liquid silk or marble. */
const Folds = ({
  colors,
  shape,
  shapeScale,
  proportion,
  softness,
  distortion,
  swirl,
  swirlIterations,
  speed,
  rotation = 0,
}: {
  colors: string[];
  shape: "checks" | "stripes" | "edge";
  shapeScale: number;
  proportion: number;
  softness: number;
  distortion: number;
  swirl: number;
  swirlIterations: number;
  speed: number;
  rotation?: number;
}) => (
  <Warp
    ref={useShaderClock(useSpeed(speed))}
    style={fill}
    colors={colors}
    shape={shape}
    shapeScale={shapeScale}
    proportion={proportion}
    softness={softness}
    distortion={distortion}
    swirl={swirl}
    swirlIterations={swirlIterations}
    rotation={rotation}
    speed={0}
    maxPixelCount={MAX_PIXELS}
  />
);

// A seeded generator, so the star field is identical on server and client.
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};

const TILE = 320;

/** A tile of stars to repeat across a layer. */
const starTile = (seed: number, count: number, maxSize: number) => {
  const random = seeded(seed);
  return Array.from({ length: count }, () => {
    const x = Math.round(random() * TILE);
    const y = Math.round(random() * TILE);
    const size = (0.6 + random() * maxSize).toFixed(1);
    const alpha = (0.45 + random() * 0.55).toFixed(2);
    return `radial-gradient(${size}px ${size}px at ${x}px ${y}px, rgba(255,255,255,${alpha}), transparent)`;
  }).join(",");
};

const STARS_FAINT = starTile(7, 28, 0.8);
const STARS_MID = starTile(19, 14, 1.2);
const STARS_BRIGHT = starTile(43, 6, 1.8);

/** Stars that twinkle in place. */
const Twinkle = ({
  stars,
  seconds,
  delay = 0,
}: {
  stars: string;
  seconds: number;
  delay?: number;
}) => (
  <div
    className="space-anim absolute inset-0 will-change-[opacity]"
    style={{
      backgroundImage: stars,
      backgroundSize: `${TILE}px ${TILE}px`,
      animation: `space-twinkle ${seconds}s ease-in-out ${delay}s infinite`,
    }}
  />
);

/** Stars drifting diagonally; one tile per loop, so it never jumps. */
const Pan = ({
  stars,
  seconds,
  opacity = 1,
}: {
  stars: string;
  seconds: number;
  opacity?: number;
}) => (
  <div
    className="space-anim absolute will-change-transform"
    style={{
      inset: `-${TILE}px 0 0 -${TILE}px`,
      opacity,
      backgroundImage: stars,
      backgroundSize: `${TILE}px ${TILE}px`,
      animation: `space-pan ${seconds}s linear infinite`,
      ["--space-tile" as string]: `${TILE}px`,
    }}
  />
);

/** Pink, violet and blue gas folding into itself. */
const Nebula = () => (
  <>
    <Mesh
      colors={[
        "#05040f",
        "#2b0f55",
        "#b8337a",
        "#06040d",
        "#5b3fd6",
        "#16518f",
      ]}
      distortion={0.9}
      swirl={0.55}
      speed={0.22}
    />
    <Twinkle stars={STARS_FAINT} seconds={7} />
    <Twinkle stars={STARS_BRIGHT} seconds={11} delay={-4} />
    <Pan stars={STARS_MID} seconds={240} opacity={0.6} />
  </>
);

/** Green and violet curtains of light rippling over a dark sky. */
const Borealis = () => (
  <>
    <Mesh
      colors={[
        "#020610",
        "#04231f",
        "#14b07e",
        "#020610",
        "#2fb8d8",
        "#5a35b8",
        "#03101a",
      ]}
      distortion={1}
      swirl={0.85}
      speed={0.26}
      rotation={-14}
    />
    <Twinkle stars={STARS_FAINT} seconds={8} />
    <Twinkle stars={STARS_MID} seconds={13} delay={-6} />
  </>
);

/** Deep space with layers of stars sliding past, like cruising. */
const Drift = () => (
  <>
    <Mesh
      colors={["#02030a", "#0b1a3a", "#11506e", "#02030a", "#3a2370"]}
      distortion={0.75}
      swirl={0.15}
      speed={0.15}
    />
    <Pan stars={STARS_FAINT} seconds={160} opacity={0.6} />
    <Pan stars={STARS_MID} seconds={90} opacity={0.85} />
    <Pan stars={STARS_BRIGHT} seconds={50} />
  </>
);

/** Cobalt, rose and violet folding over each other like liquid silk. */
const Silk = () => (
  <Folds
    colors={["#07081c", "#2438d6", "#07081c", "#e0457f", "#6a3cf0"]}
    shape="edge"
    shapeScale={0.35}
    proportion={0.42}
    softness={1}
    distortion={0.3}
    swirl={0.6}
    swirlIterations={8}
    speed={0.5}
    rotation={-20}
  />
);

/** Every warm and cool hue at once, swirling hard: a glow that won't sit still. */
const Iris = () => (
  <Mesh
    colors={[
      "#07040f",
      "#ff7a2f",
      "#ff2f7d",
      "#07040f",
      "#b43dff",
      "#2f6bff",
      "#18d0ff",
    ]}
    distortion={1}
    swirl={1}
    speed={0.26}
  />
);

/** Deep teal water with aqua and mint light moving through it. */
const Lagoon = () => (
  <Mesh
    colors={[
      "#021014",
      "#04454f",
      "#0fbfae",
      "#021014",
      "#3ce0ff",
      "#1a2f8f",
      "#7cf2c4",
    ]}
    distortion={0.9}
    swirl={0.6}
    speed={0.2}
    rotation={30}
  />
);

/** Plum and crimson with amber embers glowing through. */
const Ember = () => (
  <Mesh
    colors={["#0c0306", "#5a0f24", "#d6402a", "#0c0306", "#ff9b3d", "#7a1f5c"]}
    distortion={0.85}
    swirl={0.5}
    speed={0.18}
  />
);

/**
 * Marbled light, stirred slowly. Neighbouring hues (indigo, violet, rose
 * plum) with a single warm peach glow between the folds, so it sets a mood
 * instead of shouting every colour at once.
 */
const Prism = () => (
  <Folds
    colors={[
      "#0a0718",
      "#2a1a5e",
      "#6b3fa8",
      "#0a0718",
      "#b0507e",
      "#f2a07a",
      "#3a2470",
    ]}
    shape="checks"
    shapeScale={0.16}
    proportion={0.5}
    softness={2}
    distortion={0.2}
    swirl={0.8}
    swirlIterations={8}
    speed={0.3}
  />
);

/*
 * The sign-in scenes, also wallpapers: the colours of a dusk over red dunes
 * (rose sky, coral, wine, deep blue) and the lights of the Aurora icon.
 */

/** Ink in water: deep blue, coral, lavender and wine bleeding into the dark. */
const Ink = () => (
  <Mesh
    colors={[
      "#120f1c",
      "#225493",
      "#f65a4d",
      "#120f1c",
      "#b4b2c7",
      "#871926",
      "#64477f",
    ]}
    distortion={0.9}
    swirl={0.6}
    speed={0.2}
  />
);

/** Coral, blush, violet and blue folding over each other like satin. */
const Satin = () => (
  <Mesh
    colors={["#1a1530", "#f65a4d", "#d2bec0", "#64477f", "#225493", "#a2355e"]}
    distortion={0.35}
    swirl={1}
    speed={0.22}
    rotation={-20}
  />
);

/** Wide bands rising and falling, like dunes under a dusk sky. */
const Tide = () => (
  <Mesh
    colors={["#225493", "#64477f", "#b4b2c7", "#f65a4d", "#a2355e"]}
    distortion={1}
    swirl={0.15}
    speed={0.16}
    rotation={90}
  />
);

/** The Aurora icon's lights (lilac, gold, mint, rose) over the dark. */
const Halo = () => (
  <Mesh
    colors={["#0b0a14", "#b39cff", "#ffd98f", "#0b0a14", "#7ef0c8", "#ff9cc8"]}
    distortion={0.8}
    swirl={0.4}
    speed={0.2}
  />
);

const GradientScene = ({ scene }: { scene: GradientBackground }) => {
  const Scene = SCENES[scene];
  return <Scene />;
};

const SCENES: Record<GradientBackground, () => ReactNode> = {
  nebula: Nebula,
  borealis: Borealis,
  drift: Drift,
  silk: Silk,
  iris: Iris,
  lagoon: Lagoon,
  ember: Ember,
  prism: Prism,
  ink: Ink,
  satin: Satin,
  tide: Tide,
  halo: Halo,
};

/** Whether the scene should hold still: paused, or reduced motion. */
// The app sits open behind other windows most of the day: drawing the sky
// nobody is looking at keeps the GPU busy for nothing. It holds still until
// the window has focus again.
const subscribeWindowFocus = (onChange: () => void) => {
  window.addEventListener("focus", onChange);
  window.addEventListener("blur", onChange);
  return () => {
    window.removeEventListener("focus", onChange);
    window.removeEventListener("blur", onChange);
  };
};
const useWindowFocused = () =>
  useSyncExternalStore(
    subscribeWindowFocus,
    () => document.hasFocus(),
    () => true,
  );

const useStill = (paused: boolean) => {
  const reducedMotion = usePrefersReducedMotion();
  const focused = useWindowFocused();
  return paused || reducedMotion || !focused;
};

/** A soft shade along the top, where the lists sit, so no scene brightens
 * what's behind them. */
const TopShade = () => (
  <div
    className="absolute inset-0"
    style={{
      backgroundImage:
        "linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.12) 35%, transparent 55%)",
    }}
  />
);

export default function SpaceScene({
  scene,
  paused = false,
  className,
}: {
  scene: AnimatedBackground;
  /** Hold every layer where it is (paused by the viewer, or not hovered). */
  paused?: boolean;
  className?: string;
}) {
  const still = useStill(paused);

  return (
    <div
      aria-hidden="true"
      className={twMerge(
        "absolute inset-0 overflow-hidden bg-[#030308]",
        still && "space-paused",
        className,
      )}
    >
      <PausedContext.Provider value={still}>
        {isWaveBackground(scene) ? (
          <WaveScene scene={scene} />
        ) : (
          <GradientScene scene={scene} />
        )}
      </PausedContext.Provider>
      <TopShade />
    </div>
  );
}

const PHASE_FADE_MS = 3000;

/**
 * A mesh gradient whose colours follow the time of day. When the phase
 * changes, the new palette fades in over the old one.
 */
export function DayMesh({
  palettes,
  phase,
  paused = false,
  className,
}: {
  palettes: Record<SkyPhase, string[]>;
  phase: SkyPhase;
  paused?: boolean;
  className?: string;
}) {
  const still = useStill(paused);
  // The phase being faded out, kept only while the new one fades in.
  const [shown, setShown] = useState<{
    current: SkyPhase;
    previous: SkyPhase | null;
  }>({ current: phase, previous: null });
  if (shown.current !== phase) {
    setShown({ current: phase, previous: shown.current });
  }
  useEffect(() => {
    if (!shown.previous) return;
    const timeout = setTimeout(
      () => setShown((state) => ({ ...state, previous: null })),
      PHASE_FADE_MS,
    );
    return () => clearTimeout(timeout);
  }, [shown.previous]);

  return (
    <div
      aria-hidden="true"
      className={twMerge(
        "absolute inset-0 overflow-hidden bg-[#05060a]",
        className,
      )}
    >
      <PausedContext.Provider value={still}>
        {[shown.previous, shown.current]
          .filter((name): name is SkyPhase => name !== null)
          .map((name) => (
            <div
              key={name}
              className="absolute inset-0"
              style={
                name === shown.current && shown.previous
                  ? {
                      animation: still
                        ? undefined
                        : `space-fade-in ${PHASE_FADE_MS}ms ease-in-out both`,
                    }
                  : undefined
              }
            >
              <Mesh
                colors={palettes[name]}
                distortion={0.85}
                swirl={0.6}
                speed={0.18}
              />
            </div>
          ))}
      </PausedContext.Provider>
      <TopShade />
    </div>
  );
}
