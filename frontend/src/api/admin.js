import { api, responseData } from './client.js';
import { listEnvelope } from '../utils/admin.js';

const itemPath = (path, id) => `${path}/${encodeURIComponent(id)}`;
export async function listMovies(signal) {
  const response = await api.get('/movies/admin', {signal});
  return listEnvelope(response.data).items;
}
export async function listAdmin(resource, params, signal) {
  const response = await api.get(`/admin/${resource}`, {params, signal});
  return listEnvelope(response.data, params.page, params.limit);
}
export const movieDetails = async (id, signal) => responseData(await api.get(itemPath('/movies/admin',id),{signal}));
export const getAdminDetails = async (resource, id, signal) => responseData(await api.get(itemPath(`/admin/${resource}`,id),{signal}));
export const createMovie = async body => responseData(await api.post('/movies',body));
export const updateMovie = async (id, body) => responseData(await api.patch(itemPath('/movies',id),body));
export const archiveMovie = async id => responseData(await api.delete(itemPath('/movies',id)));
export const setCustomerStatus = async (id,isActive,reason) => responseData(await api.patch(itemPath('/admin/customers',id)+'/status',{isActive,reason}));
export const revokeCustomerSessions = async (id,reason) => responseData(await api.post(itemPath('/admin/customers',id)+'/revoke-sessions',{reason}));
export const setWalletStatus = async (id,status,reason) => responseData(await api.patch(itemPath('/admin/wallets',id)+'/status',{status,reason}));
