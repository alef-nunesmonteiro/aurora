import { t } from "@lingui/core/macro";
import { HiOutlineClock } from "react-icons/hi2";

import { addDays } from "@kan/shared/utils";

import type { PlannerActions } from "../planner/usePlannerActions";
import type { TodayData } from "./useToday";
import { projectColour } from "~/utils/cardProject";
import { toAppleHue } from "~/utils/projectHue";
import { firstFreeSlot, minutesLabel } from "../planner/plannerUtils";
import { toClock } from "./DecisionRow";
import { FocusDeck } from "./FocusDeck";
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
  const { deliver, postpone, drop } = useDayDecisions(boardPublicId);
  const minutes = data.clock.minutes;
  const nowId = data.current?.card.publicId;
  const late = data.blocks.filter(
    (card) => isLate(card, minutes) && card.publicId !== nowId,
  );
  if (!late.length) return null;

  const tomorrow = addDays(data.clock.today, 1);
  // "Later today": the next free stretch after now, the card's own time
  // not counted.
  const laterOf = new Map(
    late.map((card) => [
      card.publicId,
      firstFreeSlot(
        data.blocks.filter((other) => other.publicId !== card.publicId),
        card.endMinutes - card.startMinutes,
        minutes,
      ),
    ]),
  );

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
        <span className="text-xs text-dark-800">{t`Throw each card to a side`}</span>
      </div>
      <FocusDeck
        className="mx-0 mt-3"
        cards={late.map((card) => ({
          id: card.publicId,
          title: card.title,
          hue: toAppleHue(projectColour(card)) ?? NEUTRAL,
          meta: t`Was ${toClock(card.startMinutes)}–${toClock(card.endMinutes)}`,
          postponedCount: card.postponedCount,
          durationLabel: minutesLabel(card.endMinutes - card.startMinutes),
        }))}
        quick={{
          label: t`Later today`,
          icon: <HiOutlineClock className="h-5 w-5" />,
          hint: (card) => {
            const later = laterOf.get(card.id);
            return later == null
              ? t`No free hour left today`
              : t`Move to ${toClock(later)}`;
          },
          disabled: (card) => laterOf.get(card.id) == null,
        }}
        askWhy
        minDate={tomorrow}
        hasBacklog={!!backlogListPublicId}
        disabled={!canEdit}
        onQuick={(deckCard) => {
          const card = late.find((item) => item.publicId === deckCard.id);
          const later = laterOf.get(deckCard.id);
          if (card && later != null)
            actions.scheduleAt(
              card.publicId,
              { date: data.clock.today, time: toClock(later) },
              card.endMinutes - card.startMinutes,
            );
          return Promise.resolve();
        }}
        onOtherDay={(card, date, reason) =>
          postpone.mutateAsync({ cardPublicId: card.id, date, reason })
        }
        onBacklog={(card, reason) =>
          backlogListPublicId
            ? postpone.mutateAsync({
                cardPublicId: card.id,
                listPublicId: backlogListPublicId,
                reason,
              })
            : Promise.resolve()
        }
        onDrop={(card, reason) =>
          drop.mutateAsync({ cardPublicId: card.id, reason })
        }
        onDeliver={(card) => deliver.mutateAsync(card.id)}
      />
    </section>
  );
}
