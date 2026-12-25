import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2, Download, Upload, RefreshCw } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { TransactionForm } from '../components/transactions/TransactionForm';
import { TransactionList } from '../components/transactions/TransactionList';
import { TransactionFilters } from '../components/transactions/TransactionFilters';
import { TrashView } from '../components/transactions/TrashView';
import { transactionApi, categoryApi, downloadTransactionsCsv } from '../services/api';
import type { Transaction, TransactionFilters as TransactionFiltersType, PaginatedResponse, Category } from '../types';

export function Transactions() {
  // Includes deleted categories, so old transactions keep their names
  const [categories, setCategories] = useState<Category[]>([]);
  const navigate = useNavigate();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [trashTransactions, setTrashTransactions] = useState<Transaction[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isTrashLoading, setIsTrashLoading] = useState(false);
  const [showTrash, setShowTrash] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [filters, setFilters] = useState<TransactionFiltersType>({
    page: 1,
    page_size: 20,
    sort: 'date',
  });
  const [trashFilters, setTrashFilters] = useState<TransactionFiltersType>({
    page: 1,
    page_size: 20,
    sort: 'date',
    include_deleted: true,
  });
  const [totalCount, setTotalCount] = useState(0);
  const [trashTotalCount, setTrashTotalCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchCategories = useCallback(async () => {
    try {
      const res = await categoryApi.list(true);
      setCategories(res.data);
    } catch (err) {
      console.error('Failed to fetch categories:', err);
    }
  }, []);

  const fetchTransactions = useCallback(async (isTrash = false) => {
    if (isTrash) {
      setIsTrashLoading(true);
    } else {
      setIsLoading(true);
    }
    setError(null);

    try {
      const currentFilters = isTrash ? trashFilters : filters;
      const res = await transactionApi.list(currentFilters);
      const data: PaginatedResponse<Transaction> = res.data;

      if (isTrash) {
        setTrashTransactions(data.rows);
        setTrashTotalCount(data.total);
        setIsTrashLoading(false);
      } else {
        setTransactions(data.rows);
        setTotalCount(data.total);
        setIsLoading(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load transactions');
      if (isTrash) {
        setIsTrashLoading(false);
      } else {
        setIsLoading(false);
      }
    }
  }, [filters, trashFilters]);

  const fetchTrash = useCallback(async () => {
    setIsTrashLoading(true);
    try {
      const res = await transactionApi.listTrash(trashFilters);
      const data: PaginatedResponse<Transaction> = res.data;
      setTrashTransactions(data.rows);
      setTrashTotalCount(data.total);
      setIsTrashLoading(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load trash');
      setIsTrashLoading(false);
    }
  }, [trashFilters]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  useEffect(() => {
    fetchTransactions(false);
  }, [fetchTransactions]);

  useEffect(() => {
    if (showTrash) {
      fetchTrash();
    }
  }, [showTrash, fetchTrash]);

  const handleCreate = async (data: any) => {
    setFormError(null);
    setFormLoading(true);
    try {
      await transactionApi.create(data);
      setFormOpen(false);
      setEditingTransaction(null);
      fetchTransactions(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create transaction');
    } finally {
      setFormLoading(false);
    }
  };

  const handleUpdate = async (data: any) => {
    if (!editingTransaction) return;
    setFormError(null);
    setFormLoading(true);
    try {
      await transactionApi.update(editingTransaction.id, data);
      setFormOpen(false);
      setEditingTransaction(null);
      fetchTransactions(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to update transaction');
    } finally {
      setFormLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Move this transaction to trash?')) return;
    try {
      await transactionApi.delete(id);
      fetchTransactions(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete transaction');
    }
  };

  const handleRestore = async (id: string) => {
    try {
      await transactionApi.restore(id);
      // The main list needs the restored row too
      fetchTransactions(false);
      if (showTrash) {
        fetchTrash();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore transaction');
    }
  };

  const handlePermanentDelete = async (id: string) => {
    if (!confirm('Permanently delete this transaction? This cannot be undone. If it started a recurring series, the series ends: upcoming payments are removed and past ones stay as one-off transactions.')) return;
    try {
      await transactionApi.deletePermanently(id);
      const page = trashFilters.page || 1;
      // Step back if that was the last row on this page
      if (trashTransactions.length === 1 && page > 1) {
        setTrashFilters({ ...trashFilters, page: page - 1 });
      } else {
        fetchTrash();
      }
      // Repeats of a deleted recurring transaction stop being marked as recurring
      fetchTransactions(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to permanently delete transaction');
    }
  };

  const handleExport = async () => {
    setError(null);
    try {
      await downloadTransactionsCsv();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export CSV');
    }
  };

  const handleEdit = (transaction: Transaction) => {
    setEditingTransaction(transaction);
    setFormOpen(true);
  };

  const handleNewTransaction = () => {
    setEditingTransaction(null);
    setFormOpen(true);
  };

  const handleFiltersChange = (newFilters: TransactionFiltersType) => {
    setFilters(newFilters);
  };

  const clearFilters = () => {
    setFilters({
      page: 1,
      page_size: 20,
      sort: 'date',
    });
  };

  const hasActiveFilters = Object.keys(filters).some(
    (key) => filters[key as keyof TransactionFiltersType] !== undefined &&
    key !== 'page' && key !== 'page_size' && key !== 'sort'
  );

  const totalPages = Math.ceil(totalCount / (filters.page_size || 20));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Transactions</h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            {showTrash ? 'Manage deleted transactions' : 'Track your income and expenses'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {!showTrash && (
            <>
              <Button variant="outline" onClick={handleExport} title="Export all transactions as CSV">
                <Download className="w-4 h-4 mr-2" />
                Export
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate('/settings', { state: { tab: 'import-export' } })}
                title="Import CSV"
              >
                <Upload className="w-4 h-4 mr-2" />
                Import
              </Button>
            </>
          )}
          <Button variant="ghost" onClick={() => setShowTrash(!showTrash)}>
            {showTrash ? (
              <>
                <RefreshCw className="w-4 h-4 mr-2" />
                Back to Transactions
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4 mr-2" />
                Trash
              </>
            )}
          </Button>
          {!showTrash && (
            <Button onClick={handleNewTransaction}>
              <Plus className="w-4 h-4 mr-2" />
              New Transaction
            </Button>
          )}
        </div>
      </div>

      {error && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 px-4 py-3 rounded-lg flex items-center justify-between"
        >
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700">
            ✕
          </button>
        </motion.div>
      )}

      {/* Filters */}
      {showTrash ? (
        <TrashView
          transactions={trashTransactions}
          categories={categories}
          onRestore={handleRestore}
          onPermanentDelete={handlePermanentDelete}
          isLoading={isTrashLoading}
          totalCount={trashTotalCount}
          page={trashFilters.page || 1}
          pageSize={trashFilters.page_size || 20}
          onPageChange={(page) => setTrashFilters({ ...trashFilters, page })}
        />
      ) : (
        <>
          <TransactionFilters
            filters={filters}
            onFiltersChange={handleFiltersChange}
            onClear={clearFilters}
            hasActiveFilters={hasActiveFilters}
          />

          {/* Transactions List */}
          <TransactionList
            transactions={transactions}
            categories={categories}
            onEdit={handleEdit}
            onDelete={handleDelete}
            onRestore={handleRestore}
            isLoading={isLoading}
          />

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setFilters({ ...filters, page: (filters.page || 1) - 1 })}
                disabled={(filters.page || 1) <= 1}
              >
                Previous
              </Button>
              <span className="text-sm text-gray-500 dark:text-gray-400">
                Page {filters.page || 1} of {totalPages} ({totalCount} total)
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setFilters({ ...filters, page: (filters.page || 1) + 1 })}
                disabled={(filters.page || 1) >= totalPages}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}

      {/* Transaction Form Modal */}
      <TransactionForm
        isOpen={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingTransaction(null);
          setFormError(null);
        }}
        error={formError}
        onSubmit={editingTransaction ? handleUpdate : handleCreate}
        initialData={editingTransaction}
        isLoading={formLoading}
      />
    </div>
  );
}