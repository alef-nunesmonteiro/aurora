import { t } from "@lingui/core/macro";

import type { TodayData } from "./useToday";
import { RING, RingArc } from "~/components/RingArc";
import { minutesLabel } from "../planner/plannerUtils";

/**
 * Today's three rings, like the Activity rings: the day's cards delivered,
 * its routine, and its focus time against the goal.
 */
export function TodayRings({ data }: { data: TodayData }) {
  const { deliveries, routine, focus } = data.rings;
  const rings = [
    {
      key: "cards",
      label: t`Deliveries`,
      value: `${deliveries.done}`,
      goal: `/${deliveries.total}`,
      share: deliveries.total ? deliveries.done / deliveries.total : 0,
      colour: RING.cards,
      radius: 52,
    },
    {
      key: "routines",
      label: t`Routine`,
      value: `${routine.done}`,
      goal: `/${routine.total}`,
      share: routine.total ? routine.done / routine.total : 0,
      colour: RING.routines,
      radius: 38,
    },
    {
      key: "focus",
      label: t`Focus`,
      value: minutesLabel(Math.round(focus.minutes)),
      goal: `/${minutesLabel(focus.goal)}`,
      share: focus.goal ? focus.minutes / focus.goal : 0,
      colour: RING.focus,
      radius: 24,
    },
  ];

  return (
    <section
      aria-label={t`Rings`}
      className="flex items-center gap-5 rounded-panel bg-dark-100 px-4 py-3.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
    >
      <svg
        viewBox="0 0 120 120"
        className="h-28 w-28 shrink-0"
        role="img"
        aria-label={rings
          .map((ring) => `${ring.label}: ${Math.round(ring.share * 100)}%`)
          .join(", ")}
      >
        {rings.map((ring) => (
          <RingArc
            key={ring.key}
            radius={ring.radius}
            share={ring.share}
            colour={ring.colour}
          />
        ))}
      </svg>
      <ul className="flex min-w-0 flex-col gap-1.5">
        {rings.map((ring) => (
          <li key={ring.key}>
            <p className="text-xs font-medium" style={{ color: ring.colour }}>
              {ring.label}
            </p>
            <p className="text-lg leading-tight font-semibold text-dark-1000 tabular-nums">
              {ring.value}
              <span className="text-sm font-normal text-dark-800">
                {ring.goal}
              </span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
