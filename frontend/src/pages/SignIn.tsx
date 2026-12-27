import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { authApi } from '../services/api';
import { useAuthStore } from '../store/useAuthStore';

// The parts of Google Identity Services used here
declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: { client_id: string; callback: (res: { credential: string }) => void }) => void;
          renderButton: (element: HTMLElement, options: Record<string, string | number>) => void;
        };
      };
    };
  }
}

const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

export function SignIn() {
  const { status, expired, signedIn } = useAuthStore();
  const location = useLocation();
  const buttonRef = useRef<HTMLDivElement>(null);
  // Google's token for a new user who still has to confirm their age
  const [newUserToken, setNewUserToken] = useState<string | null>(null);
  const [isAdult, setIsAdult] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = useCallback(async (credential: string, confirmAdult: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const res = await authApi.google(credential, confirmAdult);
      signedIn(res.data);
    } catch (err) {
      const e = err as Error & { response?: { data?: { detail?: { code?: string } } } };
      if (e.response?.data?.detail?.code === 'age_confirmation_required') {
        setNewUserToken(credential);
      } else {
        setNewUserToken(null);
        setError(e.message);
      }
    } finally {
      setBusy(false);
    }
  }, [signedIn]);

  useEffect(() => {
    if (!CLIENT_ID) return;
    const showButton = () => {
      if (!window.google || !buttonRef.current) return;
      window.google.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: (res) => send(res.credential, false),
      });
      window.google.accounts.id.renderButton(buttonRef.current, { theme: 'outline', size: 'large', width: 280 });
    };
    if (window.google) {
      showButton();
      return;
    }
    let script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
    if (!script) {
      script = document.createElement('script');
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onerror = () => {
        script?.remove(); // so a reload tries again
        setError('Could not load Google sign-in. Check your connection and reload the page.');
      };
      document.head.appendChild(script);
    }
    const loaded = script;
    loaded.addEventListener('load', showButton);
    return () => loaded.removeEventListener('load', showButton);
  }, [send]);

  if (status === 'signedIn') {
    return <Navigate to={location.state?.from ?? '/overview'} replace />;
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gray-50 dark:bg-gray-900">
      <div className="w-full max-w-sm bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-8 space-y-5 text-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Flux AI</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">Track your money in rupees.</p>
        </div>

        {expired && (
          <p role="status" className="text-sm text-amber-700 dark:text-amber-300">
            Your session ended. Please sign in again.
          </p>
        )}

        {CLIENT_ID ? (
          // Kept on the page even while hidden, because Google draws into it once
          <div ref={buttonRef} className={newUserToken ? 'hidden' : 'flex justify-center min-h-[44px]'} />
        ) : (
          <p className="text-sm text-red-600 dark:text-red-400">
            Sign-in is not set up: VITE_GOOGLE_CLIENT_ID is missing.
          </p>
        )}

        {newUserToken && (
          <div className="space-y-4 text-left">
            <p className="text-sm text-gray-700 dark:text-gray-300">You are new here. One step before we create your account.</p>
            <label className="flex items-center gap-2 text-sm text-gray-900 dark:text-gray-100">
              <input type="checkbox" checked={isAdult} onChange={(e) => setIsAdult(e.target.checked)} />
              I confirm that I am 18 or older.
            </label>
            <Button className="w-full" disabled={!isAdult || busy} onClick={() => send(newUserToken, true)}>
              Create account
            </Button>
            <button type="button" className="w-full text-sm underline" onClick={() => setNewUserToken(null)}>
              Use a different account
            </button>
          </div>
        )}

        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}

        <p className="text-xs text-gray-500 dark:text-gray-400">
          <Link to="/privacy" className="underline">Privacy</Link>
          {' · '}
          <Link to="/terms" className="underline">Terms</Link>
        </p>
      </div>
    </div>
  );
}
