import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useLocation } from 'react-router-dom';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../components/ui/Tabs';
import { RecurringManager } from '../components/settings/RecurringManager';
import { CsvImportExport } from '../components/settings/CsvImportExport';
import { CategoryManagement } from '../components/settings/CategoryManagement';
import { AccountSettings } from '../components/settings/AccountSettings';
import { useAppStore } from '../store/useAppStore';
import { categoryApi } from '../services/api';

export function Settings() {
  const { categories, setCategories } = useAppStore();
  // Other pages can link straight to a tab
  const location = useLocation();
  const [activeTab, setActiveTab] = useState<string>(location.state?.tab ?? 'recurring');

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const res = await categoryApi.list(false);
        setCategories(res.data);
      } catch (err) {
        console.error('Failed to load categories:', err);
      }
    };
    fetchCategories();
  }, [setCategories]);

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
      >
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Settings</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Manage recurring transactions, import/export data, categories and your account
          </p>
        </div>
      </motion.div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
          <TabsTrigger value="recurring">
            Recurring Transactions
          </TabsTrigger>
          <TabsTrigger value="import-export">
            Import / Export
          </TabsTrigger>
          <TabsTrigger value="categories">
            Categories
          </TabsTrigger>
          <TabsTrigger value="account">
            Account
          </TabsTrigger>
        </TabsList>

        <TabsContent value="recurring" className="mt-6">
          <RecurringManager />
        </TabsContent>

        <TabsContent value="import-export" className="mt-6">
          <CsvImportExport />
        </TabsContent>

        <TabsContent value="categories" className="mt-6">
          <CategoryManagement
            categories={categories}
            onCategoriesChange={setCategories}
          />
        </TabsContent>

        <TabsContent value="account" className="mt-6">
          <AccountSettings />
        </TabsContent>
      </Tabs>
    </div>
  );
}