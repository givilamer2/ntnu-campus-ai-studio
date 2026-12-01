import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AuthService, AuthError } from './auth.ts';
import { CampusDatabase } from './db.ts';

function makeService(): { auth: AuthService; db: CampusDatabase; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-auth-'));
  const db = new CampusDatabase(path.join(dir, 'campus.sqlite'));
  return { auth: new AuthService(db, ['admin@example.com']), db, dir };
}

test('signup, signin, verification, and admin promotion work', () => {
  const { auth, db, dir } = makeService();
  try {
    const signup = auth.signUp({
      email: 'admin@example.com',
      password: 'password123',
      username: 'admin',
      displayName: 'Admin',
    });
    // Email must be verified before the configured admin email gets admin.
    assert.equal(signup.user.isAdmin, false);
    const verification = auth.createEmailVerification(signup.user.uid);
    const verified = auth.verifyEmail(verification);
    assert.equal(verified.user.emailVerified, true);
    assert.equal(verified.user.isAdmin, true);
    assert.equal(auth.authenticate(signup.token)?.isAdmin, true);

    assert.throws(() => auth.createEmailVerification(signup.user.uid), AuthError);
    assert.throws(() => auth.verifyEmail(verification), AuthError);

    const login = auth.signIn({ identifier: 'admin', password: 'password123' });
    assert.equal(login.user.uid, signup.user.uid);
    assert.throws(
      () => auth.signIn({ identifier: 'admin', password: 'wrong-password' }),
      AuthError,
    );
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('password reset is single-use and doesn’t reveal unknown accounts', () => {
  const { auth, db, dir } = makeService();
  try {
    const signup = auth.signUp({
      email: 'user@example.com',
      password: 'password123',
      username: 'user',
    });
    assert.equal(auth.createPasswordReset('missing@example.com'), null);
    const reset = auth.createPasswordReset('user');
    assert.ok(reset);
    assert.throws(
      () => auth.resetPasswordWithToken(reset!.token, 'short'),
      AuthError,
    );
    auth.resetPasswordWithToken(reset!.token, 'newpassword123');
    assert.equal(auth.authenticate(signup.token), null);
    assert.throws(() => auth.resetPasswordWithToken(reset!.token, 'newpassword123'), AuthError);
    assert.equal(
      auth.signIn({ identifier: 'user@example.com', password: 'newpassword123' }).user.uid,
      signup.user.uid,
    );
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('banning invalidates sessions and blocks sign-in until unbanned', () => {
  const { auth, db, dir } = makeService();
  try {
    const signup = auth.signUp({
      email: 'user@example.com',
      password: 'password123',
      username: 'user',
    });
    auth.banUser(signup.user.uid, 'test ban', 'admin@example.com');
    assert.equal(auth.authenticate(signup.token), null);
    assert.equal(auth.getBanForToken(signup.token)?.reason, 'test ban');
    assert.throws(
      () => auth.signIn({ identifier: 'user', password: 'password123' }),
      (err: unknown) => err instanceof AuthError && err.code === 'banned',
    );
    assert.equal(auth.unbanUser(signup.user.uid), true);
    assert.equal(
      auth.signIn({ identifier: 'user', password: 'password123' }).user.uid,
      signup.user.uid,
    );
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an unverified OAuth email cannot take over an existing account', () => {
  const { auth, db, dir } = makeService();
  try {
    const signup = auth.signUp({
      email: 'user@example.com',
      password: 'password123',
      username: 'user',
    });
    assert.throws(
      () =>
        auth.signInWithOAuthProfile(
          {
            email: 'user@example.com',
            emailVerified: false,
            sub: 'unverified-attacker',
          },
          'google',
        ),
      (err: unknown) => err instanceof AuthError && err.code === 'email-unverified',
    );
    assert.equal(auth.findOAuthIdentityUid('google', 'unverified-attacker'), null);

    // A verified provider email can still link to the existing password account.
    const code = auth.signInWithOAuthProfile(
      {
        email: 'user@example.com',
        emailVerified: true,
        sub: 'verified-user',
      },
      'google',
    );
    assert.equal(auth.exchangeOAuthCode(code).user.uid, signup.user.uid);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('oauth identities are linked and can issue codes without an email', () => {
  const { auth, db, dir } = makeService();
  try {
    const code = auth.signInWithOAuthProfile(
      {
        email: 'oauth@example.com',
        emailVerified: true,
        displayName: 'OAuth User',
        sub: 'apple-sub-1',
      },
      'apple',
    );
    assert.ok(code);
    assert.ok(auth.findOAuthIdentityUid('apple', 'apple-sub-1'));
    const exchange = auth.exchangeOAuthCode(code);
    assert.equal(exchange.user.email, 'oauth@example.com');
    const repeat = auth.createOAuthCodeForUid(exchange.user.uid);
    assert.equal(auth.exchangeOAuthCode(repeat).user.uid, exchange.user.uid);
    assert.throws(() => auth.exchangeOAuthCode(code), AuthError);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
