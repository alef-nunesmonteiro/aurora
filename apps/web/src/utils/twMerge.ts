import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge that knows the design system's tokens
 * (design-system/kan-cockpit), so `text-caption` is a size and not a colour,
 * and the named corners and shadows replace each other like the built-in ones.
 */
export const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ["xs", "block", "card", "column", "panel", "ring"],
      text: ["caption", "footnote", "callout"],
      shadow: ["float", "lift", "card"],
    },
  },
});
