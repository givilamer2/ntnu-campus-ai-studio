import { useEffect, useRef, useState } from 'react';
import { DATE_VENUES, loadGameplayState, saveGameplayState, type CampusGameplayState } from '../sim/gameplayStore';
import { createInitialDrivingTelemetry, type CarTuningConfig, type DrivingTelemetry } from '../sim/drivingPhysics';
import { createInitialGtaState, type GtaState } from '../sim/gtaSystem';

/** Persistent gameplay state plus the mutable refs consumed by the 3D viewport. */
export function useGameplayState() {
  const [gameplay, setGameplay] = useState<CampusGameplayState>(() => loadGameplayState('default'));
  const carTuningRef = useRef<CarTuningConfig>(gameplay.carTuning);
  carTuningRef.current = gameplay.carTuning;
  const drivingTelemetryRef = useRef<DrivingTelemetry>(createInitialDrivingTelemetry('automatic'));
  const gtaStateRef = useRef<GtaState>(createInitialGtaState());
  const waypointTargetRef = useRef<{ x: number; z: number; color: number } | null>(null);
  const datePartnerNpcIdRef = useRef<string | null>(null);

  useEffect(() => {
    saveGameplayState('default', gameplay);
  }, [gameplay]);

  useEffect(() => {
    datePartnerNpcIdRef.current = gameplay.activeDate?.npcId ?? null;
    if (gameplay.activeDelivery) {
      const d = gameplay.activeDelivery;
      waypointTargetRef.current =
        d.phase === 'to_pickup'
          ? { x: d.route.pickupX, z: d.route.pickupZ, color: 0xfacc15 }
          : { x: d.route.dropoffX, z: d.route.dropoffZ, color: 0x34d399 };
    } else if (gameplay.activeDate) {
      const venue = DATE_VENUES.find((v) => v.id === gameplay.activeDate?.venueId);
      waypointTargetRef.current = venue ? { x: venue.x, z: venue.z, color: 0xf472b6 } : null;
    } else {
      waypointTargetRef.current = null;
    }
  }, [gameplay.activeDelivery, gameplay.activeDate]);

  return { gameplay, setGameplay, carTuningRef, drivingTelemetryRef, gtaStateRef, waypointTargetRef, datePartnerNpcIdRef };
}
