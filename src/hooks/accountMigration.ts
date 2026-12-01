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

/** Account-owned player id derived from the signed-in uid. */
export function accountPlayerIdFor(uid: string): string {
  return `pl_acct_${uid.slice(0, 12)}`;
}

/**
 * True when the local avatar is still this tab's active guest character, i.e.
 * the case where signing in should hand the character to the new account.
 */
export function isAdoptableGuest(
  currentLocal: Pick<HumanPlayerState, 'playerId' | 'ownerUid'> | null | undefined,
  localPlayerId: string | null | undefined,
): boolean {
  return Boolean(
    currentLocal &&
      localPlayerId &&
      currentLocal.playerId === localPlayerId &&
      currentLocal.ownerUid === 'guest',
  );
}
