import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from 'react-router-dom';
import { HomeRedirect, ProtectedRoute, PublicOnly } from './auth/ProtectedRoute.jsx';
import AuthPage from './pages/AuthPage.jsx';
import AdminLayout from './layouts/AdminLayout.jsx';
import { Loading } from './components/Status.jsx';
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
import AccountPage from './pages/AccountPage.jsx';
import CustomerHome from './pages/CustomerHome.jsx';
const AdminMovies = lazy(() => import('./pages/AdminMovies.jsx'));
const AdminCustomers = lazy(() => import('./pages/AdminCustomers.jsx'));
const AdminWallets = lazy(() => import('./pages/AdminWallets.jsx'));
const AdminTransactions = lazy(() => import('./pages/AdminTransactions.jsx'));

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
        <Route path="customers" element={<Suspense fallback={<Loading/>}><AdminCustomers/></Suspense>} />
        <Route path="wallets" element={<Suspense fallback={<Loading/>}><AdminWallets/></Suspense>} />
        <Route path="transactions" element={<Suspense fallback={<Loading/>}><AdminTransactions/></Suspense>} />
        <Route path="account" element={<AccountPage />} />
      </Route>
    </Route>
    <Route element={<ProtectedRoute role="customer" />}>
      <Route path="/customer" element={<CustomerHome />} />
    </Route>
    <Route path="*" element={<HomeRedirect />} />
  </Routes>;
}
