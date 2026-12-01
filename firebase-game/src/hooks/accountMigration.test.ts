import test from 'node:test';
import assert from 'node:assert/strict';
import { retiredGuestDocId } from './accountMigration';

test('accountMigration: targets only the active local guest avatar', () => {
  assert.equal(
    retiredGuestDocId(
      { playerId: 'pl_guest_1', ownerUid: 'guest' },
      'pl_guest_1',
    ),
    'pl_guest_1',
  );
  assert.equal(
    retiredGuestDocId(
      { playerId: 'pl_guest/2', ownerUid: 'guest' },
      'pl_guest/2',
    ),
    'pl_guest_2',
  );
});

test('accountMigration: refuses arbitrary remote or signed-in players', () => {
  assert.equal(
    retiredGuestDocId({ playerId: 'pl_remote', ownerUid: 'guest' }, 'pl_local'),
    null,
  );
  assert.equal(
    retiredGuestDocId({ playerId: 'pl_account', ownerUid: 'uid_123' }, 'pl_account'),
    null,
  );
  assert.equal(retiredGuestDocId(null, 'pl_local'), null);
  assert.equal(retiredGuestDocId({ playerId: 'pl_local', ownerUid: 'guest' }, null), null);
});
