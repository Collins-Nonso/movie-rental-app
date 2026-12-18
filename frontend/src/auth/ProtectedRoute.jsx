import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from './AuthProvider.jsx';
import { homeFor } from './session.js';

export function ProtectedRoute({ role }) {
  const { authenticated, user } = useAuth();
  if (!authenticated) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to={homeFor(user.role)} replace />;
  return <Outlet />;
}

export function PublicOnly() {
  const { authenticated, user } = useAuth();
  return authenticated ? <Navigate to={homeFor(user.role)} replace /> : <Outlet />;
}

export function HomeRedirect() {
  const { authenticated, user } = useAuth();
  return <Navigate to={authenticated ? homeFor(user.role) : '/login'} replace />;
}
