import { useEffect, useState } from "react";

import { getZonedTime, getZonedToday, timeToMinutes } from "@kan/shared/utils";

const read = (timeZone: string) => {
  const now = new Date();
  return {
    today: getZonedToday(now, timeZone),
    minutes: timeToMinutes(getZonedTime(now, timeZone)),
  };
};

/**
 * The board's clock: today's date and the minutes since midnight in the
 * board's time zone, refreshed every 30 seconds. The planner and the island
 * read the same one, so they move together.
 */
export function useBoardClock(timeZone: string) {
  const [clock, setClock] = useState(() => read(timeZone));
  useEffect(() => {
    const interval = setInterval(() => setClock(read(timeZone)), 30_000);
    return () => clearInterval(interval);
  }, [timeZone]);
  return clock;
}
