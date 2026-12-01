/**
 * Compatibility shim.
 *
 * The app no longer talks to Firebase. Everything now goes through the local
 * backend in `services/localBackend.ts` (SQLite + our own auth on the VM).
 *
 * This module is kept so existing imports of ADMIN_EMAIL / isAdminUser keep
 * working without touching every call site.
 */

export { ADMIN_EMAIL, isRootAdminEmail } from './services/localBackend';

export function isAdminUser(
  user: { email?: string | null; emailVerified?: boolean; isAdmin?: boolean } | null | undefined,
): boolean {
  if (!user) return false;
  return Boolean(user.isAdmin);
}
