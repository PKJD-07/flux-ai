import { useEffect } from 'react';
import { Routes, Route, Outlet, Navigate, useLocation } from 'react-router-dom';
import { authApi, transactionApi } from './services/api';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { Button } from './components/ui/Button';
import { useTheme } from './hooks/useTheme';
import { useAppStore } from './store/useAppStore';
import { useAuthStore } from './store/useAuthStore';

// Everything inside needs a signed-in user
function RequireAuth() {
  const { status, load } = useAuthStore();
  const location = useLocation();

  if (status === 'signedOut') {
    return <Navigate to="/signin" replace state={{ from: location.pathname + location.search }} />;
  }
  if (status === 'signedIn') return <Outlet />;
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-gray-50 dark:bg-gray-900 text-gray-500 dark:text-gray-400">
      {status === 'loading' ? (
        <p>Loading...</p>
      ) : (
        <>
          <p>Could not reach the server.</p>
          <Button onClick={load}>Try again</Button>
        </>
      )}
    </div>
  );
}

function Layout() {
  const { sidebarOpen } = useAppStore();

  // The daily job may not have run, so catch up recurring rows. The server does this once a day.
  useEffect(() => {
    transactionApi.topUpRecurring().catch(() => {}); // the app works without it
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 transition-colors duration-200">
      <Header onMenuToggle={() => useAppStore.getState().toggleSidebar()} />
      <Sidebar />
      <main
        className={`transition-all duration-300 lg:pl-64 ${
          sidebarOpen ? 'lg:ml-0' : 'lg:ml-0'
        }`}
      >
        <div className="p-4 lg:p-6 pt-20 lg:pt-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

// Page components
import { Dashboard, Transactions, Budgets, AskFlux, Settings } from './pages';
import { SignIn } from './pages/SignIn';
import { Privacy } from './pages/Privacy';
import { Terms } from './pages/Terms';

function App() {
  useTheme(); // here, so the sign-in and privacy pages follow the theme too
  const load = useAuthStore((s) => s.load);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    // Another tab may have signed out or switched account, and both tabs share one cookie
    const checkUser = async () => {
      const shown = useAuthStore.getState().user;
      if (!shown) return;
      try {
        const res = await authApi.me();
        if (res.data.id !== shown.id) window.location.reload();
      } catch {
        // A 401 is already handled for every request
      }
    };
    // The Back button can restore an old page from memory, data and all
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener('focus', checkUser);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('focus', checkUser);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  return (
    <Routes>
      <Route path="/signin" element={<SignIn />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/terms" element={<Terms />} />
      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="/budgets" element={<Budgets />} />
          <Route path="/ask-flux" element={<AskFlux />} />
          <Route path="/settings" element={<Settings />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;