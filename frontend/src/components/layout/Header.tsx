import { ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';
import { authApi } from '../../services/api';
import { useAuthStore } from '../../store/useAuthStore';

interface HeaderProps {
  children?: ReactNode;
  onMenuToggle?: () => void;
}

export function Header({ children, onMenuToggle }: HeaderProps) {
  const user = useAuthStore((s) => s.user);

  const signOut = async () => {
    try {
      await authApi.signOut();
    } catch (err) {
      // Stay put: the cookie is still valid, so do not pretend to be signed out
      alert(err instanceof Error ? err.message : 'Could not sign out');
      return;
    }
    window.location.assign('/signin'); // a full reload forgets everything on screen
  };

  return (
    <header className="sticky top-0 z-30 bg-white/80 dark:bg-gray-800/80 backdrop-blur-md border-b border-gray-200 dark:border-gray-700">
      <div className="flex items-center justify-between h-16 px-4 lg:px-6">
        <div className="flex items-center gap-4">
          {onMenuToggle && (
            <button
              onClick={onMenuToggle}
              className="p-2 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg lg:hidden"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg flex items-center justify-center">
              <span className="text-white font-bold text-sm">F</span>
            </div>
            <span className="text-xl font-bold text-gray-900 dark:text-gray-100">Flux</span>
          </div>
        </div>
        <div className="flex items-center gap-4">
          {children}
          <ThemeToggle />
          {user && (
            <>
              <span className="hidden sm:inline max-w-[12rem] truncate text-sm text-gray-700 dark:text-gray-300">
                {user.name}
              </span>
              <button
                onClick={signOut}
                className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Sign out
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}