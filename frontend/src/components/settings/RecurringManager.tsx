import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Trash2, Edit, ChevronDown, Loader2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { TransactionForm, type TransactionPayload } from '../transactions/TransactionForm';
import { transactionApi, categoryApi } from '../../services/api';
import type { Transaction, RecurringSeries, Category } from '../../types';
import { formatDate, formatINRExact } from '../../utils/format';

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
    return type === 'income' ? 'text-income' : 'text-critical';
  };

  const getTypeBg = (type: 'income' | 'expense') => {
    return type === 'income' ? 'bg-income-soft' : 'bg-critical-soft';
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
            <div className="bg-surface rounded-xl p-4 border border-line">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-surface-hi rounded-lg" />
                  <div>
                    <div className="h-4 bg-surface-hi rounded w-32" />
                    <div className="h-3 bg-surface-hi rounded w-24 mt-1" />
                  </div>
                </div>
                <div className="h-6 bg-surface-hi rounded w-24" />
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
        className="bg-critical-soft border border-line-em text-critical px-4 py-3 rounded-lg flex items-center justify-between"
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
        className="text-center py-12 bg-surface rounded-xl border border-line"
      >
        <p className="text-muted">No recurring transactions</p>
        <p className="text-sm text-muted mt-1">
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
          className="bg-surface rounded-xl border border-line overflow-hidden"
        >
          <button
            onClick={() => toggleExpand(s.id)}
            className="w-full p-4 flex flex-wrap items-center gap-3 text-left hover:bg-surface-hi transition-colors"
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
            {/* On a narrow screen a long amount drops to its own line instead of squeezing the name */}
            <div className="flex-1 basis-40 min-w-0">
              <div className="flex items-center gap-2">
                <h4 className="font-medium text-ink truncate">
                  {s.description}
                </h4>
                <span className="px-2 py-0.5 text-xs bg-surface-el text-accent rounded">
                  {getFrequencyLabel(s.frequency)}
                </span>
              </div>
              <div className="flex items-center gap-3 text-sm text-muted mt-1">
                <span>{s.paused ? 'Paused' : `Next: ${s.upcoming.length > 0 ? formatDate(s.upcoming[0].date) : 'none'}`}</span>
                <span>• {s.upcoming.length} upcoming</span>
              </div>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <span className={`font-semibold ${getTypeColor(s.type)}`}>
                {s.type === 'income' ? '+' : '-'}
                {formatINRExact(s.amount)}
              </span>
              <ChevronDown
                className={`w-5 h-5 text-muted transition-transform ${expandedSeries === s.id ? 'rotate-180' : ''}`}
              />
            </div>
          </button>

          {expandedSeries === s.id && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="border-t border-line bg-surface-el"
            >
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                  <div>
                    <p className="text-muted">Description</p>
                    <p className="font-medium text-ink">{s.description}</p>
                  </div>
                  <div>
                    <p className="text-muted">Amount</p>
                    <p className={`font-medium ${getTypeColor(s.type)}`}>
                      {s.type === 'income' ? '+' : '-'}
                      {formatINRExact(s.amount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted">Frequency</p>
                    <p className="font-medium text-ink">{getFrequencyLabel(s.frequency)}</p>
                  </div>
                  <div>
                    <p className="text-muted">Category</p>
                    <p className="font-medium text-ink">{categoryName(s.category_id)}</p>
                  </div>
                  <div>
                    <p className="text-muted">Payment Method</p>
                    <p className="font-medium text-ink">{s.payment_method || 'Not specified'}</p>
                  </div>
                  <div>
                    <p className="text-muted">Status</p>
                    <p className="font-medium text-ink">
                      {s.paused ? 'Paused' : 'Active'}
                    </p>
                  </div>
                </div>

                {s.notes && (
                  <div className="pt-3 border-t border-line">
                    <p className="text-muted">Notes</p>
                    <p className="text-sm text-ink italic">{s.notes}</p>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-3 border-t border-line">
                  <Button variant="surface" size="sm" onClick={() => { setFormError(null); setEditing(s); }}>
                    <Edit className="w-4 h-4 mr-1" />
                    Edit Series
                  </Button>
                  {s.paused ? (
                    <Button variant="surface" size="sm" onClick={() => handleResumeSeries(s.id)}>
                      Resume Series
                    </Button>
                  ) : (
                    <Button variant="surface" size="sm" onClick={() => handlePauseSeries(s.id)}>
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

                <div className="pt-3 border-t border-line">
                  <p className="text-sm font-medium text-ink mb-2">Upcoming</p>
                  {s.upcoming.length === 0 ? (
                    <p className="text-sm text-muted">No upcoming payments</p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {s.upcoming.slice(0, 10).map((instance) => (
                        <div
                          key={instance.id}
                          className="flex items-center justify-between p-2 bg-surface rounded-lg border border-line"
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-sm text-muted">
                              {formatDate(instance.date)}
                            </span>
                            <span className={`font-medium ${getTypeColor(instance.type)}`}>
                              {instance.type === 'income' ? '+' : '-'}
                              {formatINRExact(instance.amount)}
                            </span>
                          </div>
                          {instance.is_recurring && (
                            <span className="px-2 py-0.5 text-xs bg-surface-el text-accent rounded">
                              Recurring
                            </span>
                          )}
                        </div>
                      ))}
                      {s.upcoming.length > 10 && (
                        <p className="text-sm text-muted text-center py-2">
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