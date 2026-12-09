/**
 * The small reward when a card gets done: a soft two-note chime, a burst of
 * confetti from where it happened, and a pulse event the island listens to.
 * Quiet when the system asks for reduced motion (no confetti) or the sound
 * is off.
 */

export const CELEBRATE_EVENT = "kan:celebrate";

/** What got done, for the island's live activity. */
export interface CelebrateDetail {
  title?: string;
  note?: string;
}
const SOUND_STORAGE_KEY = "kan_sound";

export const isSoundOn = () => {
  try {
    return localStorage.getItem(SOUND_STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
};

export const setSoundOn = (on: boolean) => {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, on ? "on" : "off");
  } catch {
    // Not remembered.
  }
};

let audio: AudioContext | null = null;

/** A bright major third, like a glass tapped twice. */
const playChime = () => {
  if (!isSoundOn()) return;
  try {
    audio ??= new AudioContext();
    const context = audio;
    const now = context.currentTime;
    [
      { frequency: 880, at: 0 },
      { frequency: 1318.5, at: 0.09 },
    ].forEach(({ frequency, at }) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now + at);
      gain.gain.linearRampToValueAtTime(0.12, now + at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.5);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(now + at);
      oscillator.stop(now + at + 0.55);
    });
  } catch {
    // No audio: the confetti still says it.
  }
};

/**
 * One clean tonal tick: a pure sine that starts instantly and dies within a
 * few milliseconds. No noise, so nothing sounds muffled or gritty.
 */
const tick = (
  context: AudioContext,
  at: number,
  { pitch, gain, length }: { pitch: number; gain: number; length: number },
) => {
  const tone = context.createOscillator();
  const level = context.createGain();
  tone.type = "sine";
  tone.frequency.setValueAtTime(pitch, at);
  level.gain.setValueAtTime(0.0001, at);
  level.gain.exponentialRampToValueAtTime(gain, at + 0.001);
  level.gain.exponentialRampToValueAtTime(0.0001, at + length);
  tone.connect(level).connect(context.destination);
  tone.start(at);
  tone.stop(at + length + 0.005);
};

// Kan's key: the done chime is A5 and E6 (a fifth), so the island's click
// is tuned to the same A: it sounds like part of the same instrument, a
// glassy one, like the aurora panels it sits under.
const A5 = 880;

/**
 * The island's note: D5, a tone under the E5 the Planner had (the one that
 * felt right), and the fourth of Kan's A, so it sits in tune with the done
 * chime. Every island button plays it.
 */
export const ISLAND_NOTE = 587.33;

/** Half way into a hold: the faintest tick, the click about to land. */
export const playPeek = (root: number = A5) => {
  if (!isSoundOn()) return;
  try {
    audio ??= new AudioContext();
    tick(audio, audio.currentTime, {
      pitch: root * 2,
      gain: 0.018,
      length: 0.008,
    });
  } catch {
    // No audio: the motion still says it.
  }
};

/**
 * The press landing: a soft, clean click in the manner of a MacBook's
 * Force Touch trackpad or the iPhone keyboard, tuned to Kan's key: a clean
 * tick a fifth above the root, a softer tone on the root and, barely there,
 * a glassy octave that rings a moment longer. Gone in a few hundredths.
 * The island plays it on ISLAND_NOTE.
 */
export const playTap = (root: number = A5) => {
  if (!isSoundOn()) return;
  try {
    audio ??= new AudioContext();
    const context = audio;
    const now = context.currentTime;
    // The same click on any root: the tick a fifth above, the body on the
    // root, the glass an octave up.
    tick(context, now, { pitch: root * 1.5, gain: 0.065, length: 0.014 });
    tick(context, now, { pitch: root, gain: 0.055, length: 0.032 });
    tick(context, now + 0.004, { pitch: root * 2, gain: 0.012, length: 0.06 });
  } catch {
    // No audio: the motion still says it.
  }
};

const COLOURS = [
  "#30d158",
  "#0a84ff",
  "#ffd60a",
  "#ff9f0a",
  "#bf5af2",
  "#f5f5f7",
];

/** About forty pieces thrown up from a point, falling for a second. */
const burstConfetti = (x: number, y: number) => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = document.createElement("canvas");
  const ratio = window.devicePixelRatio || 1;
  canvas.width = window.innerWidth * ratio;
  canvas.height = window.innerHeight * ratio;
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: "100vw",
    height: "100vh",
    pointerEvents: "none",
    zIndex: "100",
  });
  document.body.appendChild(canvas);
  const context = canvas.getContext("2d");
  if (!context) {
    canvas.remove();
    return;
  }
  context.scale(ratio, ratio);
  const pieces = Array.from({ length: 42 }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
    const speed = 5 + Math.random() * 6;
    return {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 4 + Math.random() * 4,
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.4,
      colour: COLOURS[Math.floor(Math.random() * COLOURS.length)] ?? "#fff",
    };
  });
  const started = performance.now();
  const frame = (time: number) => {
    const elapsed = time - started;
    context.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (const piece of pieces) {
      piece.vy += 0.28;
      piece.vx *= 0.985;
      piece.x += piece.vx;
      piece.y += piece.vy;
      piece.rotation += piece.spin;
      context.save();
      context.globalAlpha = Math.max(1 - elapsed / 1300, 0);
      context.translate(piece.x, piece.y);
      context.rotate(piece.rotation);
      context.fillStyle = piece.colour;
      context.fillRect(
        -piece.size / 2,
        -piece.size / 4,
        piece.size,
        piece.size / 2,
      );
      context.restore();
    }
    if (elapsed < 1300) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
};

let lastPointer = { x: 0, y: 0 };
if (typeof window !== "undefined") {
  window.addEventListener(
    "pointerdown",
    (event) => {
      lastPointer = { x: event.clientX, y: event.clientY };
    },
    { capture: true, passive: true },
  );
}

/** Celebrate a finished card, from where the person last clicked. */
export const celebrate = (detail: CelebrateDetail = {}) => {
  if (typeof window === "undefined") return;
  const x = lastPointer.x || window.innerWidth / 2;
  const y = lastPointer.y || window.innerHeight / 2;
  playChime();
  burstConfetti(x, y);
  window.dispatchEvent(
    new CustomEvent<CelebrateDetail>(CELEBRATE_EVENT, { detail }),
  );
};
