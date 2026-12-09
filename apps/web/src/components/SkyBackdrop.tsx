import { useEffect, useState } from "react";

import type { SkyPhase } from "~/utils/boardBackgrounds";
import { useSpaceMotionPaused } from "~/hooks/useSpaceMotionPaused";
import {
  BOARD_BACKGROUND_GRADIENTS,
  dayMeshPalettes,
  isAnimatedBackground,
  isDynamicBackground,
  isFixedBackground,
} from "~/utils/boardBackgrounds";
import { twMerge } from "~/utils/twMerge";
import SpaceScene, { DayMesh } from "./SpaceScene";

/** Dawn 05:00–09:00, day to 16:30, dusk to 19:30, night to 05:00. */
const phaseAt = (date: Date): SkyPhase => {
  const hour = date.getHours() + date.getMinutes() / 60;
  if (hour >= 5 && hour < 9) return "dawn";
  if (hour >= 9 && hour < 16.5) return "day";
  if (hour >= 16.5 && hour < 19.5) return "dusk";
  return "night";
};

const useSkyPhase = () => {
  const [phase, setPhase] = useState<SkyPhase>("day");
  useEffect(() => {
    const update = () => setPhase(phaseAt(new Date()));
    update();
    const interval = setInterval(update, 60_000);
    return () => clearInterval(interval);
  }, []);
  return phase;
};

// Tiny stars for the cosmos backdrop: a few dot layers at different sizes.
const STARS = [
  "radial-gradient(1px 1px at 20px 30px, #fff, transparent)",
  "radial-gradient(1px 1px at 120px 80px, rgba(255,255,255,0.8), transparent)",
  "radial-gradient(1.5px 1.5px at 60px 140px, #fff, transparent)",
  "radial-gradient(1px 1px at 170px 20px, rgba(255,255,255,0.7), transparent)",
  "radial-gradient(1px 1px at 90px 190px, rgba(255,255,255,0.6), transparent)",
  "radial-gradient(1.5px 1.5px at 190px 120px, rgba(255,255,255,0.9), transparent)",
].join(",");

// Film grain, so the gradient never bands.
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/**
 * The backdrop behind the board (design-system/kan-cockpit, SkyBackdrop).
 * The default Aurora and the dynamic presets (Hills, Desert, Mars, Cosmos)
 * are live mesh gradients whose colours follow the hour, fading between
 * phases; fixed presets stay put; animated ones are flowing gradient scenes.
 * With reduced motion nothing drifts.
 */
export default function SkyBackdrop({
  className,
  background,
  paused = false,
}: {
  className?: string;
  /** The board's preset; anything unknown falls back to the Aurora. */
  background?: string | null;
  /** Hold still while something covers the board, so the GPU can rest. */
  paused?: boolean;
}) {
  const phase = useSkyPhase();
  const motionPaused = useSpaceMotionPaused() || paused;
  const dynamic = isDynamicBackground(background) ? background : null;
  const preset = isFixedBackground(background) ? background : null;
  const animated = isAnimatedBackground(background) ? background : null;
  const dayMesh = preset || animated ? null : dayMeshPalettes(dynamic);

  return (
    <div
      aria-hidden="true"
      className={twMerge(
        "pointer-events-none fixed inset-0 -z-10 overflow-hidden",
        className,
      )}
    >
      {animated && <SpaceScene scene={animated} paused={motionPaused} />}
      {dayMesh && (
        <DayMesh palettes={dayMesh} phase={phase} paused={motionPaused} />
      )}
      {preset && (
        <div
          className="absolute inset-0"
          style={{ backgroundImage: BOARD_BACKGROUND_GRADIENTS[preset] }}
        />
      )}
      {/* The routine streak warms the sky once the day's routine is done. */}
      <div
        className="absolute inset-0 mix-blend-screen transition-opacity duration-[1400ms] ease-out [html:not(.dark)_&]:mix-blend-multiply"
        style={{
          opacity: "var(--streak-warm, 0)",
          background:
            "radial-gradient(ellipse at 50% 110%, var(--streak-tier, #ffb340) 0, transparent 60%), radial-gradient(ellipse at 15% 0%, color-mix(in srgb, var(--streak-tier, #ffb340) 70%, #ff2d55) 0, transparent 45%), radial-gradient(ellipse at 90% 20%, color-mix(in srgb, var(--streak-tier, #ffb340) 60%, #ffd60a) 0, transparent 40%)",
        }}
      />
      {dynamic === "cosmos" && (
        <div
          className={twMerge(
            "absolute inset-0 transition-opacity duration-[2000ms]",
            phase === "day" ? "opacity-30" : "opacity-90",
          )}
          style={{ backgroundImage: STARS, backgroundSize: "220px 220px" }}
        />
      )}
      <div
        className="absolute inset-0 opacity-[0.1] mix-blend-overlay"
        style={{ backgroundImage: GRAIN }}
      />
    </div>
  );
}
