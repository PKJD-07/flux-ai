import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Trash2, Edit, ChevronDown, Loader2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { transactionApi } from '../../services/api';
import type { Transaction, RecurringSeries } from '../../types';
import { formatINR } from '../../utils/format';
import { format } from 'date-fns';

interface RecurringManagerProps {
  onTransactionEdit?: (transaction: Transaction) => void;
}

export function RecurringManager({ onTransactionEdit }: RecurringManagerProps) {
  const [series, setSeries] = useState<RecurringSeries[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedSeries, setExpandedSeries] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ templateId: string } | null>(null);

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
  }, [fetchSeries]);

  const toggleExpand = (seriesId: string) => {
    setExpandedSeries(expandedSeries === seriesId ? null : seriesId);
  };

  const handleDeleteSeries = async (templateId: string) => {
    if (!confirm('Delete this recurring series? This will remove all future instances.')) return;
    setDeleteConfirm({ templateId });
    try {
      await transactionApi.delete(templateId, 'future');
      fetchSeries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete recurring series');
    } finally {
      setDeleteConfirm(null);
    }
  };

  const handlePauseSeries = async (templateId: string) => {
    if (!confirm('Pause this recurring series? Future instances will not be created.')) return;
    try {
      await transactionApi.update(templateId, { is_recurring: false }, 'future');
      fetchSeries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to pause recurring series');
    }
  };

  const handleResumeSeries = async (templateId: string) => {
    try {
      await transactionApi.update(templateId, { is_recurring: true }, 'future');
      fetchSeries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resume recurring series');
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
      case 'daily': return 'Daily';
      case 'weekly': return 'Weekly';
      case 'monthly': return 'Monthly';
      case 'yearly': return 'Yearly';
      default: return freq || 'Custom';
    }
  };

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
          key={s.template.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.05, duration: 0.2 }}
          className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden"
        >
          <button
            onClick={() => toggleExpand(s.template.id)}
            className="w-full p-4 flex items-center gap-3 text-left hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
          >
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center ${getTypeBg(s.template.type)} flex-shrink-0`}
            >
              {s.template.type === 'income' ? (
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
                  {s.template.description}
                </h4>
                <span className="px-2 py-0.5 text-xs bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 rounded">
                  {getFrequencyLabel(s.template.recurring_frequency)}
                </span>
              </div>
              <div className="flex items-center gap-3 text-sm text-gray-500 dark:text-gray-400 mt-1">
                <span>Next: {s.instances.length > 0 ? format(new Date(s.instances[0].date), 'MMM d, yyyy') : 'N/A'}</span>
                <span>• {s.instances.length} upcoming</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className={`font-semibold ${getTypeColor(s.template.type)}`}>
                {s.template.type === 'income' ? '+' : '-'}
                {formatINR(parseFloat(s.template.amount))}
              </span>
              <ChevronDown
                className={`w-5 h-5 text-gray-400 transition-transform ${expandedSeries === s.template.id ? 'rotate-180' : ''}`}
              />
            </div>
          </button>

          {expandedSeries === s.template.id && (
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
                    <p className="font-medium text-gray-900 dark:text-gray-100">{s.template.description}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 dark:text-gray-400">Amount</p>
                    <p className={`font-medium ${getTypeColor(s.template.type)}`}>
                      {s.template.type === 'income' ? '+' : '-'}
                      {formatINR(parseFloat(s.template.amount))}
                    </p>
                  </div>
                  <div>
                    <p className="text-gray-500 dark:text-gray-400">Frequency</p>
                    <p className="font-medium text-gray-900 dark:text-gray-100">{getFrequencyLabel(s.template.recurring_frequency)}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 dark:text-gray-400">Category</p>
                    <p className="font-medium text-gray-900 dark:text-gray-100">Category ID: {s.template.category_id}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 dark:text-gray-400">Payment Method</p>
                    <p className="font-medium text-gray-900 dark:text-gray-100">{s.template.payment_method || 'Not specified'}</p>
                  </div>
                  <div>
                    <p className="text-gray-500 dark:text-gray-400">Status</p>
                    <p className="font-medium text-gray-900 dark:text-gray-100">
                      {s.template.is_recurring ? 'Active' : 'Paused'}
                    </p>
                  </div>
                </div>

                {s.template.notes && (
                  <div className="pt-3 border-t border-gray-200 dark:border-gray-700">
                    <p className="text-gray-500 dark:text-gray-400">Notes</p>
                    <p className="text-sm text-gray-900 dark:text-gray-100 italic">{s.template.notes}</p>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-3 border-t border-gray-200 dark:border-gray-700">
                  {onTransactionEdit && (
                    <Button variant="outline" size="sm" onClick={() => onTransactionEdit(s.template)}>
                      <Edit className="w-4 h-4 mr-1" />
                      Edit Template
                    </Button>
                  )}
                  {s.template.is_recurring ? (
                    <Button variant="outline" size="sm" onClick={() => handlePauseSeries(s.template.id)}>
                      Pause Series
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => handleResumeSeries(s.template.id)}>
                      Resume Series
                    </Button>
                  )}
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => handleDeleteSeries(s.template.id)}
                    disabled={deleteConfirm?.templateId === s.template.id}
                  >
                    {deleteConfirm?.templateId === s.template.id ? (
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
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-2">Upcoming Instances</p>
                  {s.instances.length === 0 ? (
                    <p className="text-sm text-gray-500 dark:text-gray-400">No upcoming instances</p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {s.instances.slice(0, 10).map((instance) => (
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
                      {s.instances.length > 10 && (
                        <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-2">
                          +{s.instances.length - 10} more instances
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
    </motion.div>
  );
}