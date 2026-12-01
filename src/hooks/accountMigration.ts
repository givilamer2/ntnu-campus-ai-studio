import type { HumanPlayerState } from '../sim/types';

/**
 * Returns the Firestore doc id of the guest avatar this tab owns, but only when
 * it is still the active local player. Remote player ids are never trusted as
 * cleanup targets.
 */
export function retiredGuestDocId(
  currentLocal: Pick<HumanPlayerState, 'playerId' | 'ownerUid'> | null | undefined,
  localPlayerId: string | null | undefined,
): string | null {
  if (!currentLocal || !localPlayerId) return null;
  if (currentLocal.ownerUid !== 'guest' || currentLocal.playerId !== localPlayerId) {
    return null;
  }
  const safeId = currentLocal.playerId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
  return safeId || null;
}
