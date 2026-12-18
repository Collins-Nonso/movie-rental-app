import axios from 'axios';
import { clearSession, getSession, rotateSession } from '../auth/session.js';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api/v1';
const options = { baseURL, timeout: 15000, headers: { Accept: 'application/json' } };

export const publicApi = axios.create(options);
export const api = axios.create(options);

export function responseData(response) {
  if (response?.data?.success !== true || response.data.data == null) {
    throw new Error('Unexpected response from Movie Rental API.');
  }
  return response.data.data;
}

// Display only safe, short API messages. Never expose tokens or Axios config.
export function errorMessage(error) {
  if (error?.code === 'ERR_CANCELED') return '';
  if (error?.response?.status >= 500) return 'The server is temporarily unavailable. Try again.';
  if (error?.code === 'ECONNABORTED') return 'Request timed out. Please try again.';
  const message = error?.response?.data?.message;
  if (typeof message === 'string' && message.length <= 240) return message;
  if (!error?.response && error?.isAxiosError) return 'Cannot reach the API. Check that the backend is running.';
  return error instanceof Error ? error.message : 'Something went wrong.';
}

let refreshFlight = null;

export function refreshAccess(expectedVersion) {
  const current = getSession();
  if (!current || current.version !== expectedVersion)
    return Promise.reject(new Error('Session ended.'));
  if (refreshFlight?.version === expectedVersion) return refreshFlight.promise;

  const flight = { version: expectedVersion };
  flight.promise = (async () => {
    try {
      const data = responseData(await publicApi.post('/auth/refresh', {
        refreshToken: current.refreshToken,
      }));
      if (!rotateSession(expectedVersion, current.refreshToken, data)) {
        throw new Error('Session changed.');
      }
      return getSession();
    } catch (error) {
      clearSession(expectedVersion);
      throw error;
    } finally {
      if (refreshFlight === flight) refreshFlight = null;
    }
  })();
  refreshFlight = flight;
  return flight.promise;
}

api.interceptors.request.use(config => {
  const current = getSession();
  if (!current || (config._sessionVersion !== undefined && config._sessionVersion !== current.version)) {
    throw new axios.CanceledError('Session ended.');
  }
  if (current) {
    config.headers.set('Authorization', `Bearer ${current.accessToken}`);
    config._sessionVersion = current.version;
    config._sentAccessToken = current.accessToken;
  }
  return config;
});

api.interceptors.response.use(response => response, async error => {
  const request = error.config;
  const current = getSession();
  const status = error.response?.status;
  if (!request || !current || current.version !== request._sessionVersion) throw error;

  if (status === 403 && error.response?.data?.message === 'Account is inactive') {
    clearSession(current.version);
    throw error;
  }
  if (status !== 401) throw error;
  // CSV GETs create an audit entry; do not automatically replay them.
  if (request._noAutoRetry) throw error;
  if (request._retried) {
    clearSession(current.version);
    throw error;
  }
  // Only automatically replay safe reads; never auto-resubmit financial writes.
  if (!['get', 'head', 'options'].includes(request.method?.toLowerCase())) throw error;
  request._retried = true;
  if (request._sentAccessToken === current.accessToken) {
    await refreshAccess(current.version);
  }
  if (getSession()?.version !== current.version) throw error;
  return api.request(request);
});
