// Access and refresh tokens remain exclusively in JavaScript memory.
let credentials = null;
let version = 0;
let snapshot = { user: null, authenticated: false };
const listeners = new Set();

function emit() {
  snapshot = {
    user: credentials?.user ?? null,
    authenticated: Boolean(credentials),
  };
  listeners.forEach((listener) => listener());
}

export function validUser(user) {
  return Boolean(user && (user.id || user._id) &&
    ['admin', 'customer'].includes(user.role) && user.isActive !== false);
}

export function setSession(data) {
  if (typeof data?.accessToken !== 'string' || !data.accessToken ||
      typeof data?.refreshToken !== 'string' || !data.refreshToken ||
      !validUser(data.user)) {
    throw new Error('The server returned an invalid login response.');
  }
  version += 1;
  credentials = {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    user: data.user,
    version,
  };
  emit();
  return version;
}

export function getSession() { return credentials; }
export function getSnapshot() { return snapshot; }
export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function rotateSession(expectedVersion, previousRefreshToken, data) {
  if (!credentials || credentials.version !== expectedVersion ||
      credentials.refreshToken !== previousRefreshToken) return false;
  if (typeof data?.accessToken !== 'string' || !data.accessToken ||
      typeof data?.refreshToken !== 'string' || !data.refreshToken ||
      data.refreshToken === previousRefreshToken) {
    throw new Error('The server returned an invalid refresh response.');
  }
  const user = data.user ?? credentials.user;
  if (!validUser(user)) throw new Error('Account is no longer active.');
  credentials = { ...credentials, accessToken: data.accessToken,
    refreshToken: data.refreshToken, user };
  emit();
  return true;
}

export function updateUser(expectedVersion, user) {
  if (!credentials || credentials.version !== expectedVersion) return false;
  if (!validUser(user)) throw new Error('Account is no longer active.');
  credentials = { ...credentials, user };
  emit();
  return true;
}

export function clearSession(expectedVersion) {
  if (expectedVersion !== undefined &&
      credentials?.version !== expectedVersion) return false;
  credentials = null;
  version += 1;
  emit();
  return true;
}

export function homeFor(role) {
  return role === 'admin' ? '/admin/dashboard' : '/customer';
}
