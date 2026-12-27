import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Outlet, Navigate, useLocation } from 'react-router-dom';
import { authApi } from './services/api';
import { AppShell } from './components/layout/AppShell';
import { Button } from './components/ui/Button';
import { Skeleton } from './components/ui/Skeleton';
import { WakeNotice } from './components/ui/WakeNotice';
import { useTheme } from './hooks/useTheme';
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
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-ink-2">
      {status === 'loading' ? (
        <div className="w-full max-w-sm space-y-3" role="status" aria-label="Loading">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <>
          <p>Could not reach the server.</p>
          <Button onClick={load}>Try again</Button>
        </>
      )}
    </div>
  );
}

// Page components
import { Overview, Income, Expenses, CashFlow, Savings, Goals, Accounts, Transactions, Budgets, AskFlux, Settings } from './pages';
import { SignIn } from './pages/SignIn';
import { Privacy } from './pages/Privacy';
import { Terms } from './pages/Terms';

// Loaded only when a lesson is wanted
const Learn = lazy(() => import('./pages/Learn'));
const Lesson = lazy(() => import('./pages/Lesson'));

// The component gallery exists only on the dev server, not in the built app
const UiPreview = import.meta.env.DEV ? lazy(() => import('./pages/UiPreview')) : null;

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
    <>
    <WakeNotice />
    <Routes>
      <Route path="/signin" element={<SignIn />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/terms" element={<Terms />} />
      {UiPreview && (
        <Route element={<AppShell />}>
          <Route path="/dev/ui" element={<Suspense fallback={null}><UiPreview /></Suspense>} />
        </Route>
      )}
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          {/* "/" is the public landing page, which is a separate file */}
          <Route path="/" element={<Navigate to="/overview" replace />} />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="/budgets" element={<Budgets />} />
          <Route path="/ask-flux" element={<AskFlux />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/overview" element={<Overview />} />
          <Route path="/income" element={<Income />} />
          <Route path="/expenses" element={<Expenses />} />
          <Route path="/cash-flow" element={<CashFlow />} />
          <Route path="/savings" element={<Savings />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/learn" element={<Suspense fallback={null}><Learn /></Suspense>} />
          <Route path="/learn/:slug" element={<Suspense fallback={null}><Lesson /></Suspense>} />
          <Route path="/accounts" element={<Accounts />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/overview" replace />} />
    </Routes>
    </>
  );
}

export default App;