import { useEffect, useState } from 'react';
import type { MutableRefObject } from 'react';
import { formatSimTime } from '../sim/campusEngine';
import type { SimulationState } from '../sim/types';
import { getAlesundDateLabel, getAlesundMinuteOfDay, getSkyState } from '../services/astronomy';

/** Keeps the HUD and simulation clock pinned to real Ålesund wall time. */
export function useLiveAlesundClock(simRef: MutableRefObject<SimulationState>) {
  const [liveSkyLabel, setLiveSkyLabel] = useState(() => formatSimTime(getAlesundMinuteOfDay()));
  const [liveDateLabel, setLiveDateLabel] = useState(() => getAlesundDateLabel());
  const [liveSkyIsNight, setLiveSkyIsNight] = useState(
    () => getSkyState(new Date()).sun.altitude < -2,
  );

  useEffect(() => {
    const update = () => {
      const now = new Date();
      const liveMinute = getAlesundMinuteOfDay();
      // Keep NPC routines and the planner clock aligned with the real HUD clock
      // even after the tab has been backgrounded.
      simRef.current.simMinuteOfDay = liveMinute;
      setLiveSkyLabel(formatSimTime(liveMinute));
      setLiveDateLabel(getAlesundDateLabel());
      setLiveSkyIsNight(getSkyState(now).sun.altitude < -2);
    };
    update();
    const timer = window.setInterval(update, 30000);
    return () => window.clearInterval(timer);
  }, [simRef]);

  return { liveSkyLabel, liveDateLabel, liveSkyIsNight };
}
