import { Routes, Route, Outlet } from 'react-router-dom';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { useTheme } from './hooks/useTheme';
import { useAppStore } from './store/useAppStore';

function Layout() {
  useTheme();
  const { sidebarOpen } = useAppStore();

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

// Page components - will be implemented in subsequent tasks
import { Dashboard } from './pages/Dashboard';

function Transactions() {
  return <div>Transactions - Coming Soon</div>;
}

function Budgets() {
  return <div>Budgets - Coming Soon</div>;
}

function AskFlux() {
  return <div>Ask Flux - Coming Soon</div>;
}

function Settings() {
  return <div>Settings - Coming Soon</div>;
}

function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/transactions" element={<Transactions />} />
        <Route path="/budgets" element={<Budgets />} />
        <Route path="/ask-flux" element={<AskFlux />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
    </Routes>
  );
}

export default App;