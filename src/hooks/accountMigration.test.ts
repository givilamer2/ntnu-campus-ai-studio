import test from 'node:test';
import assert from 'node:assert/strict';
import { accountPlayerIdFor, isAdoptableGuest, retiredGuestDocId } from './accountMigration';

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

test('accountMigration: derives a stable account player id', () => {
  assert.equal(accountPlayerIdFor('abcdefghijklmnop'), 'pl_acct_abcdefghijkl');
  assert.equal(accountPlayerIdFor('short'), 'pl_acct_short');
});

test('accountMigration: adopts only the active local guest character', () => {
  assert.equal(isAdoptableGuest({ playerId: 'pl_guest_1', ownerUid: 'guest' }, 'pl_guest_1'), true);
  assert.equal(isAdoptableGuest({ playerId: 'pl_guest_1', ownerUid: 'guest' }, 'pl_other'), false);
  assert.equal(isAdoptableGuest({ playerId: 'pl_acct_1', ownerUid: 'uid_1' }, 'pl_acct_1'), false);
  assert.equal(isAdoptableGuest(null, 'pl_guest_1'), false);
});
