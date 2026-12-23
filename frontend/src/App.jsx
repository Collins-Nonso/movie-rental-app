import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from 'react-router-dom';
import { HomeRedirect, ProtectedRoute, PublicOnly } from './auth/ProtectedRoute.jsx';
import AuthPage from './pages/AuthPage.jsx';
import AdminLayout from './layouts/AdminLayout.jsx';
import { Loading } from './components/Status.jsx';
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
import AccountPage from './pages/AccountPage.jsx';
import CustomerLayout from './layouts/CustomerLayout.jsx';
const CustomerWallet = lazy(() => import('./pages/CustomerWallet.jsx'));
const CustomerDeposits = lazy(() => import('./pages/CustomerDeposits.jsx'));
const CustomerDepositDetails = lazy(() => import('./pages/CustomerDeposits.jsx').then(m=>({default:m.CustomerDepositDetails})));
const CustomerWithdrawals = lazy(() => import('./pages/CustomerWithdrawals.jsx'));
const CustomerWithdrawalDetails = lazy(() => import('./pages/CustomerWithdrawals.jsx').then(m=>({default:m.CustomerWithdrawalDetails})));
const CustomerSaved = lazy(() => import('./pages/CustomerSaved.jsx'));
const CustomerNotifications = lazy(() => import('./pages/CustomerNotifications.jsx'));
const CustomerHome = lazy(() => import('./pages/CustomerHome.jsx'));
const CustomerCatalogue = lazy(() => import('./pages/CustomerCatalogue.jsx'));
const CustomerMovieDetails = lazy(() => import('./pages/CustomerMovieDetails.jsx'));
const CustomerRecords = lazy(() => import('./pages/CustomerRecords.jsx').then(m=>({default:m.CustomerRecords})));
const CustomerRecordDetails = lazy(() => import('./pages/CustomerRecords.jsx').then(m=>({default:m.CustomerRecordDetails})));
const AdminMedia = lazy(() => import("./pages/AdminMedia.jsx"));
const CustomerPlayer = lazy(() => import("./pages/CustomerPlayer.jsx"));
const CustomerHistory = lazy(() => import("./pages/CustomerPlayer.jsx").then(m=>({default:m.CustomerHistory})));
const AdminMovies = lazy(() => import('./pages/AdminMovies.jsx'));
const AdminCustomers = lazy(() => import('./pages/AdminCustomers.jsx'));
const AdminWallets = lazy(() => import('./pages/AdminWallets.jsx'));
const AdminTransactions = lazy(() => import('./pages/AdminTransactions.jsx'));

const AdminPayments = lazy(() => import('./pages/AdminPayments.jsx'));
const AdminRentals = lazy(() => import('./pages/AdminRentals.jsx'));
const AdminDocument = lazy(() => import('./pages/AdminDocument.jsx'));
const AdminInvoices = lazy(() => import('./pages/AdminInvoices.jsx'));
const AdminReports = lazy(() => import('./pages/AdminReports.jsx'));
const AdminSystemHealth=lazy(()=>import("./pages/AdminSystemHealth.jsx"));
const AdminSettings=lazy(()=>import('./pages/AdminSettings.jsx'));
const AdminAnnouncements=lazy(()=>import('./pages/AdminAnnouncements.jsx'));
const AdminReviews=lazy(()=>import('./pages/AdminReviews.jsx'));
const SupportCentre=lazy(()=>import('./pages/SupportCentre.jsx'));
const AdminAuditLogs = lazy(() => import('./pages/AdminAuditLogs.jsx'));
export default function App() {
  return <Routes>
    <Route path="/" element={<HomeRedirect />} />
    <Route element={<PublicOnly />}>
      <Route path="/login" element={<AuthPage key="login" mode="login" />} />
      <Route path="/register" element={<AuthPage key="register" mode="register" />} />
    </Route>
    <Route element={<ProtectedRoute role="admin" />}>
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<Suspense fallback={<Loading text="Loading dashboard…" />}><Dashboard /></Suspense>} />
        <Route path="movies" element={<Suspense fallback={<Loading/>}><AdminMovies/></Suspense>} />
        <Route path="movies/:id/media" element={<Suspense fallback={<Loading/>}><AdminMedia/></Suspense>} />
        <Route path="customers" element={<Suspense fallback={<Loading/>}><AdminCustomers/></Suspense>} />
        <Route path="wallets" element={<Suspense fallback={<Loading/>}><AdminWallets/></Suspense>} />
        <Route path="transactions/:id/print" element={<Suspense fallback={<Loading/>}><AdminDocument kind="transactions"/></Suspense>} />
        <Route path="invoices/:id/print" element={<Suspense fallback={<Loading/>}><AdminDocument kind="invoices"/></Suspense>} />
        <Route path="transactions" element={<Suspense fallback={<Loading/>}><AdminTransactions/></Suspense>} />
        <Route path="payments" element={<Suspense fallback={<Loading/>}><AdminPayments/></Suspense>} />
        <Route path="rentals" element={<Suspense fallback={<Loading/>}><AdminRentals/></Suspense>} />
        <Route path="invoices" element={<Suspense fallback={<Loading/>}><AdminInvoices/></Suspense>} />
        <Route path="reports" element={<Suspense fallback={<Loading/>}><AdminReports/></Suspense>} />
        <Route path="system-health" element={<Suspense fallback={<Loading/>}><AdminSystemHealth/></Suspense>} />
        <Route path="settings" element={<Suspense fallback={<Loading/>}><AdminSettings/></Suspense>} />
        <Route path="announcements" element={<Suspense fallback={<Loading/>}><AdminAnnouncements/></Suspense>} />
        <Route path="reviews" element={<Suspense fallback={<Loading/>}><AdminReviews/></Suspense>} />
        <Route path="support" element={<Suspense fallback={<Loading/>}><SupportCentre key="admin" admin/></Suspense>} />
        <Route path="audit-logs" element={<Suspense fallback={<Loading/>}><AdminAuditLogs/></Suspense>} />
        <Route path="account" element={<AccountPage />} />
      </Route>
    </Route>
    <Route element={<ProtectedRoute role="customer" />}>
      <Route path="/customer" element={<CustomerLayout />}>
        <Route index element={<Suspense fallback={<Loading/>}><CustomerHome/></Suspense>} />
        <Route path="movies" element={<Suspense fallback={<Loading/>}><CustomerCatalogue/></Suspense>} />
        <Route path="movies/:id" element={<Suspense fallback={<Loading/>}><CustomerMovieDetails/></Suspense>} />
        <Route path="saved" element={<Suspense fallback={<Loading/>}><CustomerSaved/></Suspense>} />
        <Route path="support" element={<Suspense fallback={<Loading/>}><SupportCentre key="customer"/></Suspense>} />
        <Route path="notifications" element={<Suspense fallback={<Loading/>}><CustomerNotifications/></Suspense>} />
        <Route path="rentals" element={<Suspense fallback={<Loading/>}><CustomerRecords key="rentals" resource="rentals"/></Suspense>} />
        <Route path="rentals/:id" element={<Suspense fallback={<Loading/>}><CustomerRecordDetails resource="rentals"/></Suspense>} />
        <Route path="rentals/:id/watch" element={<Suspense fallback={<Loading/>}><CustomerPlayer/></Suspense>} />
        <Route path="history" element={<Suspense fallback={<Loading/>}><CustomerHistory/></Suspense>} />
        <Route path="invoices" element={<Suspense fallback={<Loading/>}><CustomerRecords key="invoices" resource="invoices"/></Suspense>} />
        <Route path="invoices/:id" element={<Suspense fallback={<Loading/>}><CustomerRecordDetails resource="invoices"/></Suspense>} />
        <Route path="wallet" element={<Suspense fallback={<Loading/>}><CustomerWallet/></Suspense>} />
        <Route path="deposits" element={<Suspense fallback={<Loading/>}><CustomerDeposits/></Suspense>} />
        <Route path="deposits/:reference" element={<Suspense fallback={<Loading/>}><CustomerDepositDetails/></Suspense>} />
        <Route path="withdrawals" element={<Suspense fallback={<Loading/>}><CustomerWithdrawals/></Suspense>} />
        <Route path="withdrawals/:reference" element={<Suspense fallback={<Loading/>}><CustomerWithdrawalDetails/></Suspense>} />
        <Route path="account" element={<AccountPage/>} />
      </Route>
    </Route>
    <Route path="*" element={<HomeRedirect />} />
  </Routes>;
}
