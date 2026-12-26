import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Trash2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { accountApi } from '../../services/api';
import { useAuthStore } from '../../store/useAuthStore';

const CARD = 'bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 space-y-3';

export function AccountSettings() {
  const user = useAuthStore((s) => s.user);
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const download = async () => {
    setError(null);
    try {
      const res = await accountApi.export();
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'flux-data.json';
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download your data');
    }
  };

  const deleteAccount = async () => {
    setBusy(true);
    setError(null);
    try {
      await accountApi.delete(confirmText);
      window.location.assign('/signin'); // a full reload forgets everything on screen
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete your account');
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <div className={CARD}>
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Your data</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Signed in as {user?.email}. Download everything we hold about you as a JSON file.
        </p>
        <Button onClick={download} leftIcon={<Download className="w-4 h-4" />}>
          Download my data
        </Button>
      </div>

      <div className={CARD}>
        <h3 className="text-lg font-semibold text-red-600 dark:text-red-400">Delete account</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          This permanently deletes your account and all your data. It cannot be undone.
        </p>
        <label className="block text-sm text-gray-700 dark:text-gray-300">
          Type DELETE to confirm
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            className="mt-1 block w-full max-w-xs px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
          />
        </label>
        <Button
          variant="surface"
          onClick={deleteAccount}
          disabled={confirmText !== 'DELETE' || busy}
          leftIcon={<Trash2 className="w-4 h-4 text-red-500" />}
        >
          Delete my account
        </Button>
      </div>

      <p className="text-sm text-gray-500 dark:text-gray-400">
        <Link to="/privacy" className="underline">Privacy</Link>
        {' · '}
        <Link to="/terms" className="underline">Terms</Link>
      </p>
    </div>
  );
}
