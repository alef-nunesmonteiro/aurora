import { t } from "@lingui/core/macro";

import { addDays } from "@kan/shared/utils";

import type { PlannerActions } from "../planner/usePlannerActions";
import type { TodayData } from "./useToday";
import { toAppleHue } from "~/utils/projectHue";
import { firstFreeSlot, minutesLabel } from "../planner/plannerUtils";
import { DecisionRow, toClock } from "./DecisionRow";
import { isLate } from "./today";
import { useDayDecisions } from "./useDayDecisions";

const NEUTRAL = "#8e8e93";

/**
 * "Passou do horário": today's blocks whose time is over and still open,
 * each with a way out right here: delivered after all, later today (the next
 * free hour), another day at the same time, the backlog, or drop it. The one
 * shown in "Agora" stays there. Nothing shows while nothing is late.
 */
export function LateCards({
  data,
  boardPublicId,
  backlogListPublicId,
  actions,
  canEdit,
}: {
  data: TodayData;
  boardPublicId: string;
  backlogListPublicId: string | null;
  actions: PlannerActions;
  canEdit: boolean;
}) {
  const { deliver, postpone, drop, busy } = useDayDecisions(boardPublicId);
  const minutes = data.clock.minutes;
  const nowId = data.current?.card.publicId;
  const late = data.blocks.filter(
    (card) => isLate(card, minutes) && card.publicId !== nowId,
  );
  if (!late.length) return null;

  const tomorrow = addDays(data.clock.today, 1);

  return (
    <section
      aria-label={t`Past their time`}
      className="rounded-panel bg-dark-100 px-4 pt-3.5 pb-3 shadow-[inset_0_0_0_1px_rgba(255,159,10,0.35)]"
    >
      <div className="flex items-baseline justify-between">
        <h3 className="text-[15px] font-semibold text-dark-1000">
          {t`Past their time`}{" "}
          <span className="text-[#ff9f0a] tabular-nums">{late.length}</span>
        </h3>
        <span className="text-xs text-dark-800">{t`Give each one a place`}</span>
      </div>
      <ul className="mt-2.5 grid gap-1.5">
        {late.map((card) => {
          const duration = card.endMinutes - card.startMinutes;
          // The next free stretch after now, the card's own time not counted.
          const later = firstFreeSlot(
            data.blocks.filter((other) => other.publicId !== card.publicId),
            duration,
            minutes,
          );
          return (
            <DecisionRow
              key={card.publicId}
              id={`late-${card.publicId}`}
              title={card.title}
              hue={toAppleHue(card.labels[0]?.colourCode) ?? NEUTRAL}
              meta={[
                t`Was ${toClock(card.startMinutes)}–${toClock(card.endMinutes)}`,
                card.postponedCount
                  ? t`postponed ${card.postponedCount}×`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              onDeliver={() => deliver.mutate(card.publicId)}
              quickLabel={t`Later today`}
              quickTitle={
                later === null
                  ? t`No free hour left today`
                  : t`Move to ${toClock(later)}`
              }
              quickDisabled={later === null}
              minDate={tomorrow}
              durationLabel={minutesLabel(duration)}
              hasBacklog={!!backlogListPublicId}
              askWhy
              disabled={busy || !canEdit}
              onQuick={() =>
                later !== null &&
                actions.scheduleAt(
                  card.publicId,
                  { date: data.clock.today, time: toClock(later) },
                  duration,
                )
              }
              onOtherDay={(date, reason) =>
                postpone.mutate({ cardPublicId: card.publicId, date, reason })
              }
              onBacklog={(reason) =>
                backlogListPublicId &&
                postpone.mutate({
                  cardPublicId: card.publicId,
                  listPublicId: backlogListPublicId,
                  reason,
                })
              }
              onDrop={(reason) =>
                drop.mutate({ cardPublicId: card.publicId, reason })
              }
            />
          );
        })}
      </ul>
    </section>
  );
}
