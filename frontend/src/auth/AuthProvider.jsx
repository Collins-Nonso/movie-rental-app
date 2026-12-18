import { createContext, useContext, useSyncExternalStore } from 'react';
import { api, publicApi, responseData, refreshAccess } from '../api/client.js';
import { clearSession, getSession, getSnapshot, setSession, subscribe } from './session.js';

const AuthContext = createContext(null);

async function signIn(email, password) {
  const data = responseData(await publicApi.post('/auth/login', { email, password }));
  if (typeof data.accessToken !== 'string' || !data.accessToken) {
    throw new Error('The server returned an invalid login response.');
  }
  try {
    const user = responseData(await publicApi.get('/auth/me', {
      headers: { Authorization: `Bearer ${data.accessToken}` },
    }));
    setSession({ ...data, user });
    return user;
  } catch (error) {
    // A login that cannot confirm its profile must not become a local session.
    try { await publicApi.post('/auth/logout', undefined, {
      headers: { Authorization: `Bearer ${data.accessToken}` },
    }); } catch { /* local session was never created */ }
    throw error;
  }
}

async function register(fields) {
  return responseData(await publicApi.post('/auth/register', {
    firstName: fields.firstName,
    lastName: fields.lastName,
    email: fields.email,
    ...(fields.phone.trim() ? { phone: fields.phone.trim() } : {}),
    password: fields.password,
    confirmPassword: fields.confirmPassword,
  }));
}

async function signOut() {
  const current = getSession();
  if (!current) return true;
  try {
    try {
      await api.post('/auth/logout');
    } catch (error) {
      if (error.response?.status !== 401 || getSession()?.version !== current.version) throw error;
      await refreshAccess(current.version);
      if (getSession()?.version !== current.version) throw new Error('Session changed.');
      await api.post('/auth/logout');
    }
    return true;
  } catch {
    return false;
  } finally {
    clearSession(current.version);
  }
}

export function AuthProvider({ children }) {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return <AuthContext.Provider value={{ ...snapshot, signIn, register, signOut }}>
    {children}
  </AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is missing.');
  return value;
}
