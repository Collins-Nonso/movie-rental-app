import { api, responseData } from './client.js';

export async function fetchDashboard(signal) {
  const [summary, growth] = await Promise.all([
    api.get('/admin/dashboard', { signal }),
    api.get('/admin/dashboard/customer-growth', { params: { months: 12 }, signal }),
  ]);
  const data = responseData(summary);
  const series = responseData(growth).growth;
  if (!data.customers || !data.movies || !data.rentals || !data.wallets ||
      !data.payments || !data.revenue || !Array.isArray(data.recentTransactions) ||
      !Array.isArray(data.recentCustomers) || !Array.isArray(series)) {
    throw new Error('The dashboard API response does not match the expected structure.');
  }
  return { summary: data, growth: series };
}
