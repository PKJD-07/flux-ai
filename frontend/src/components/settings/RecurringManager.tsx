import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Trash2, Edit, ChevronDown, Loader2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { TransactionForm, type TransactionPayload } from '../transactions/TransactionForm';
import { transactionApi, categoryApi } from '../../services/api';
import type { Transaction, RecurringSeries, Category } from '../../types';
import { formatINR } from '../../utils/format';
import { format } from 'date-fns';

export function RecurringManager() {
  const [series, setSeries] = useState<RecurringSeries[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedSeries, setExpandedSeries] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editing, setEditing] = useState<RecurringSeries | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchSeries = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await transactionApi.listRecurringSeries();
      setSeries(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load recurring series');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSeries();
    categoryApi.list(true)
      .then((res) => setCategories(res.data))
      .catch(() => {}); // only the names are missing
  }, [fetchSeries]);

  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Unknown';

  const toggleExpand = (seriesId: string) => {
    setExpandedSeries(expandedSeries === seriesId ? null : seriesId);
  };

  const handleDeleteSeries = async (id: string) => {
    if (!confirm('Delete this series? Upcoming payments are removed. Past ones stay.')) return;
    setDeletingId(id);
    try {
      await transactionApi.delete(id, 'future');
      await fetchSeries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete recurring series');
    } finally {
      setDeletingId(null);
    }
  };

  const handlePauseSeries = async (id: string) => {
    if (!confirm('Pause this series? Upcoming payments are removed until you resume.')) return;
    try {
      await transactionApi.pauseSeries(id);
      await fetchSeries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to pause recurring series');
    }
  };

  const handleResumeSeries = async (id: string) => {
    try {
      await transactionApi.resumeSeries(id);
      await fetchSeries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resume recurring series');
    }
  };

  const handleEditSeries = async (data: TransactionPayload) => {
    if (!editing) return;
    setFormError(null);
    setIsSaving(true);
    try {
      // null frequency cannot happen here: the series form always has one
      await transactionApi.update(editing.id, data as Partial<Transaction>, 'future');
      setEditing(null);
      await fetchSeries();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to update recurring series');
    } finally {
      setIsSaving(false);
    }
  };

  const getTypeColor = (type: 'income' | 'expense') => {
    return type === 'income' ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400';
  };

  const getTypeBg = (type: 'income' | 'expense') => {
    return type === 'income' ? 'bg-green-50 dark:bg-green-900/20' : 'bg-red-50 dark:bg-red-900/20';
  };

  const getFrequencyLabel = (freq?: string) => {
    switch (freq) {
      case 'weekly': return 'Weekly';
      case 'monthly': return 'Monthly';
      case 'quarterly': return 'Quarterly';
      case 'yearly': return 'Yearly';
      default: return freq || 'Custom';
    }
  };

  // Memoised: a new object on every render would reset the form while typing
  const formSource = useMemo(
    () =>
      editing && {
        ...editing,
        date: editing.start_date,
        is_recurring: true,
        recurring_frequency: editing.frequency,
      },
    [editing]
  );

  if (isLoading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            className="animate-pulse"
          >
            <div className="bg-white dark:bg-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-gray-200 dark:bg-gray-700 rounded-lg" />
                  <div>
                    <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-32" />
                    <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-24 mt-1" />
                  </div>
                </div>
                <div className="h-6 bg-gray-200 dark:bg-gray-700 rounded w-24" />
              </div>
            </div>
          </motion.div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 px-4 py-3 rounded-lg flex items-center justify-between"
      >
        <span>{error}</span>
        <Button variant="ghost" size="sm" onClick={fetchSeries}>
          <Loader2 className="w-4 h-4 mr-1 animate-spin" />
          Retry
        </Button>
      </motion.div>
    );
  }

  if (!series || series.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="text-center py-12 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700"
      >
        <p className="text-gray-500 dark:text-gray-400">No recurring transactions</p>
        <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">
          Recurring transactions will appear here once created
        </p>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-4"
    >
      {series.map((s, index) => (
        <motion.div
          key={s.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.05, duration: 0.2 }}
          className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden"
        >
          <button
            onClick={() => toggleExpand(s.id)}
            className="w-full p-4 flex items-center gap-3 text-left hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
          >
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center ${getTypeBg(s.type)} flex-shrink-0`}
            >
              {s.type === 'income' ? (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              ) : (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7H4a2 2 0 01-2-2V5a2 2 0 012-2h16a2 2 0 012 2v2a2 2 0 01-2 2m-5 9a2 2 0 01-2-2v-2a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 12v4m0 4h.01" />
                </svg>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h4 className="font-medium text-gray-900 dark:text-gray-100 truncate">
                  {s.description}
                </h4>
                <span className="px-2 py-0.5 text-xs bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 rounded">
                  {getFrequencyLabel(s.frequency)}
                </span>
              </div>
              <div className="flex items-center gap-3 text-sm text-gray-500 dark:text-gray-400 mt-1">
                <span>{s.paused ? 'Paused' : `Next: ${s.upcoming.length > 0 ? format(new Date(s.upcoming[0].date), 'MMM d, yyyy') : 'none'}`}</span>
                <span>• {s.upcoming.length} upcoming</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className={`font-semibold ${getTypeColor(s.type)}`}>
                {s.type === 'income' ? '+' : '-'}
                {formatINR(parseFloat(s.amount))}
              </span>
              <ChevronDown
                className={`w-5 h-5 text-gray-400 transition-transform ${expandedSeries === s.id ? 'rotate-180' : ''}`}
              />
            </div>
          </button>

          {expandedSeries === s.id && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="border-t border-gray-100 dark:border-gray-700 bg-gray-50 dark:bg-gray-700/50"
            >
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                  <div>
                    <p className="text-gray-500 dark:text-gray-400">Description</p>
                    <p className="font-medium text-gray-900 dark:text-gray-100">{s.description}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 dark:text-gray-400">Amount</p>
                    <p className={`font-medium ${getTypeColor(s.type)}`}>
                      {s.type === 'income' ? '+' : '-'}
                      {formatINR(parseFloat(s.amount))}
                    </p>
                  </div>
                  <div>
                    <p className="text-gray-500 dark:text-gray-400">Frequency</p>
                    <p className="font-medium text-gray-900 dark:text-gray-100">{getFrequencyLabel(s.frequency)}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 dark:text-gray-400">Category</p>
                    <p className="font-medium text-gray-900 dark:text-gray-100">{categoryName(s.category_id)}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 dark:text-gray-400">Payment Method</p>
                    <p className="font-medium text-gray-900 dark:text-gray-100">{s.payment_method || 'Not specified'}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 dark:text-gray-400">Status</p>
                    <p className="font-medium text-gray-900 dark:text-gray-100">
                      {s.paused ? 'Paused' : 'Active'}
                    </p>
                  </div>
                </div>

                {s.notes && (
                  <div className="pt-3 border-t border-gray-200 dark:border-gray-700">
                    <p className="text-gray-500 dark:text-gray-400">Notes</p>
                    <p className="text-sm text-gray-900 dark:text-gray-100 italic">{s.notes}</p>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-3 border-t border-gray-200 dark:border-gray-700">
                  <Button variant="outline" size="sm" onClick={() => { setFormError(null); setEditing(s); }}>
                    <Edit className="w-4 h-4 mr-1" />
                    Edit Series
                  </Button>
                  {s.paused ? (
                    <Button variant="outline" size="sm" onClick={() => handleResumeSeries(s.id)}>
                      Resume Series
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => handlePauseSeries(s.id)}>
                      Pause Series
                    </Button>
                  )}
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => handleDeleteSeries(s.id)}
                    disabled={deletingId === s.id}
                  >
                    {deletingId === s.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <Trash2 className="w-4 h-4 mr-1" />
                        Delete Series
                      </>
                    )}
                  </Button>
                </div>

                <div className="pt-3 border-t border-gray-200 dark:border-gray-700">
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-2">Upcoming</p>
                  {s.upcoming.length === 0 ? (
                    <p className="text-sm text-gray-500 dark:text-gray-400">No upcoming payments</p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {s.upcoming.slice(0, 10).map((instance) => (
                        <div
                          key={instance.id}
                          className="flex items-center justify-between p-2 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700"
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-sm text-gray-500 dark:text-gray-400">
                              {format(new Date(instance.date), 'MMM d, yyyy')}
                            </span>
                            <span className={`font-medium ${getTypeColor(instance.type)}`}>
                              {instance.type === 'income' ? '+' : '-'}
                              {formatINR(parseFloat(instance.amount))}
                            </span>
                          </div>
                          {instance.is_recurring && (
                            <span className="px-2 py-0.5 text-xs bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 rounded">
                              Recurring
                            </span>
                          )}
                        </div>
                      ))}
                      {s.upcoming.length > 10 && (
                        <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-2">
                          +{s.upcoming.length - 10} more
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </motion.div>
      ))}

      <TransactionForm
        isOpen={Boolean(editing)}
        isSeries
        initialData={formSource}
        onClose={() => setEditing(null)}
        onSubmit={handleEditSeries}
        isLoading={isSaving}
        error={formError}
      />
    </motion.div>
  );
}