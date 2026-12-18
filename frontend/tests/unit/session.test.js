import test from 'node:test';
import assert from 'node:assert/strict';
import { setSession, clearSession, getSession, getSnapshot, rotateSession, updateUser, homeFor } from '../../src/auth/session.js';
import { formatKobo, formatCount, formatDate, fullName, label } from '../../src/utils/format.js';

const user = { id: 'fixture', role: 'admin', firstName: 'Test', lastName: 'Admin', isActive: true };
const fresh = () => {
  clearSession();
  return setSession({ accessToken: 'access-test', refreshToken: 'refresh-test', user });
};

test('session keeps credentials out of the React snapshot', () => {
  fresh();
  assert.equal(getSnapshot().authenticated, true);
  assert.equal(getSnapshot().user.role, 'admin');
  assert.equal(getSnapshot().refreshToken, undefined);
  assert.equal(getSession().refreshToken, 'refresh-test');
  clearSession();
  assert.equal(getSnapshot().authenticated, false);
});

test('roles route to their respective workspaces', () => {
  assert.equal(homeFor('admin'), '/admin/dashboard');
  assert.equal(homeFor('customer'), '/customer');
});

test('invalid or inactive login responses are rejected', () => {
  assert.throws(() => setSession({ accessToken:'a', refreshToken:'b', user:{ ...user, role:'owner' } }));
  assert.throws(() => setSession({ accessToken:'a', refreshToken:'b', user:{ ...user, isActive:false } }));
});

test('token rotation updates the original session only', () => {
  const version = fresh();
  assert.equal(rotateSession(version, 'refresh-test', {
    accessToken: 'new-access', refreshToken: 'new-refresh',
  }), true);
  assert.equal(getSession().refreshToken, 'new-refresh');
  assert.equal(rotateSession(version, 'refresh-test', { accessToken: 'bad', refreshToken: 'bad' }), false);
  clearSession();
});

test('logout prevents a delayed refresh from restoring a session', () => {
  const version = fresh();
  clearSession(version);
  assert.equal(rotateSession(version, 'refresh-test', {
    accessToken: 'new', refreshToken: 'new',
  }), false);
  assert.equal(getSession(), null);
});

test('a stale response cannot replace or clear a different login', () => {
  const first = fresh();
  const next = setSession({ accessToken:'next-a', refreshToken:'next-b', user:{ ...user, role:'customer' } });
  assert.equal(updateUser(first, user), false);
  assert.equal(clearSession(first), false);
  assert.equal(getSession().version, next);
  assert.equal(getSnapshot().user.role, 'customer');
  clearSession();
});

test('formatters preserve zero and refuse missing or fractional kobo', () => {
  assert.match(formatKobo(440000), /4,400\.00/);
  assert.match(formatKobo(0), /0\.00/);
  assert.equal(formatKobo(undefined), '—');
  assert.equal(formatKobo(1.5), '—');
  assert.equal(formatCount(0), '0');
  assert.equal(formatDate('bad'), '—');
  assert.equal(fullName(user), 'Test Admin');
  assert.equal(label('rental_payment'), 'Rental payment');
});
