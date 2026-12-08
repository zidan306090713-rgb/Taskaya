import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { useAuth } from './lib/auth';

// كل صفحة في ملف لوحدها: المتصفح بيحمّل الصفحة اللي فاتحها بس
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Login = lazy(() => import('./pages/Login'));
const Orders = lazy(() => import('./pages/Orders'));
const Posts = lazy(() => import('./pages/Posts'));
const Profile = lazy(() => import('./pages/Profile'));
const WalletPage = lazy(() => import('./pages/Wallet'));

const Splash = () => <div className="splash"><div className="spinner" /></div>;

function RequireLaundry({ children }: { children: ReactNode }) {
  const { loading, session } = useAuth();
  if (loading) return <Splash />;
  if (!session) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <Suspense fallback={<Splash />}>
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequireLaundry><Layout /></RequireLaundry>}>
        <Route index element={<Dashboard />} />
        <Route path="orders" element={<Orders />} />
        <Route path="posts" element={<Posts />} />
        <Route path="wallet" element={<WalletPage />} />
        <Route path="profile" element={<Profile />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}
