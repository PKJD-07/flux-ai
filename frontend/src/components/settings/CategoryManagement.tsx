import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Plus, Trash2, Edit, ChevronRight, ChevronDown, X, Loader2, RotateCcw } from 'lucide-react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { categoryApi } from '../../services/api';
import type { Category } from '../../types';

interface CategoryManagementProps {
  categories: Category[];
  onCategoriesChange: (categories: Category[]) => void;
}

interface CategoryFormData {
  name: string;
  kind: Category['kind'];
  parent_id?: string;
}

const EMPTY_FORM: CategoryFormData = { name: '', kind: 'expense' };

export function CategoryManagement({ categories, onCategoriesChange }: CategoryManagementProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [formData, setFormData] = useState<CategoryFormData>(EMPTY_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set());
  const [showTrash, setShowTrash] = useState(false);

  const fetchCategories = useCallback(async (includeDeleted: boolean) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await categoryApi.list(includeDeleted);
      onCategoriesChange(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load categories');
    } finally {
      setIsLoading(false);
    }
  }, [onCategoriesChange]);

  useEffect(() => {
    let mounted = true;
    fetchCategories(showTrash).then(() => {
      if (!mounted) return;
    });
    return () => { mounted = false; };
  }, [fetchCategories, showTrash]);

  const handleCreate = async () => {
    if (!formData.name.trim()) {
      setError('Category name is required');
      return;
    }
    setIsSubmitting(true);
    try {
      await categoryApi.create(formData.name.trim(), formData.parent_id || undefined, formData.kind);
      setIsFormOpen(false);
      setFormData(EMPTY_FORM);
      fetchCategories(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create category');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdate = async () => {
    if (!editingCategory || !formData.name.trim()) {
      setError('Category name is required');
      return;
    }
    setIsSubmitting(true);
    try {
      await categoryApi.update(editingCategory.id, formData.name.trim(), formData.parent_id || undefined);
      setIsFormOpen(false);
      setEditingCategory(null);
      setFormData(EMPTY_FORM);
      fetchCategories(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update category');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this category and its subcategories? Past transactions and reports keep them. Budgets from this month onward are removed, and recurring payments using them are paused.')) return;
    setIsLoading(true);
    try {
      await categoryApi.delete(id);
      fetchCategories(showTrash);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete category');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRestore = async (id: string) => {
    setIsLoading(true);
    try {
      await categoryApi.restore(id);
      fetchCategories(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore category');
    } finally {
      setIsLoading(false);
    }
  };

  const handleEdit = (category: Category) => {
    setEditingCategory(category);
    setFormData({
      name: category.name,
      kind: category.kind,
      parent_id: category.parent_category_id ?? undefined,
    });
    setIsFormOpen(true);
  };

  const handleNewCategory = () => {
    setEditingCategory(null);
    setFormData(EMPTY_FORM);
    setIsFormOpen(true);
  };

  const toggleExpand = (catId: string) => {
    setExpandedCats(prev => {
      const next = new Set(prev);
      if (next.has(catId)) next.delete(catId);
      else next.add(catId);
      return next;
    });
  };

  const getChildCategories = (parentId?: string) =>
    // The API sends null for "no parent", so treat null and undefined the same
    categories.filter(c => (c.parent_category_id ?? undefined) === parentId);

  const renderCategory = (category: Category, depth = 0) => {
    const children = getChildCategories(category.id);
    const isExpanded = expandedCats.has(category.id);
    const isDeleted = showTrash && !!category.deleted_at;
    const hasChildren = children.length > 0;

    return (
      <div key={category.id}>
        <motion.div
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          className={`flex items-center gap-3 p-3 rounded-lg border transition-colors ${
            isDeleted
              ? 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/10'
              : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700/50'
          }`}
          style={{ marginLeft: `${depth * 24}px` }}
        >
          {hasChildren ? (
            <button
              onClick={() => toggleExpand(category.id)}
              className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
              aria-label={isExpanded ? 'Collapse' : 'Expand'}
            >
              {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          ) : (
            <div className="w-6" />
          )}

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h4 className={`font-medium truncate ${
                isDeleted ? 'text-red-700 dark:text-red-400 line-through' : 'text-gray-900 dark:text-gray-100'
              }`}>
                {category.name}
              </h4>
              {category.kind === 'income' && (
                <span className="px-2 py-0.5 text-xs bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-300 rounded">
                  Income
                </span>
              )}
              {category.is_default && (
                <span className="px-2 py-0.5 text-xs bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 rounded">
                  Default
                </span>
              )}
              {category.is_custom && !category.is_default && (
                <span className="px-2 py-0.5 text-xs bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded">
                  Custom
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isDeleted ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleRestore(category.id)}
                disabled={isLoading}
                title="Restore"
              >
                <RotateCcw className="w-4 h-4 text-green-500" />
              </Button>
            ) : (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleEdit(category)}
                  disabled={isLoading}
                  title="Edit"
                >
                  <Edit className="w-4 h-4 text-indigo-500" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDelete(category.id)}
                  disabled={isLoading}
                  title="Delete"
                >
                  <Trash2 className="w-4 h-4 text-red-500" />
                </Button>
              </>
            )}
          </div>
        </motion.div>

        {hasChildren && isExpanded && (
          <div className="mt-1 space-y-1">
            {children.map(child => renderCategory(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const rootCategories = getChildCategories(undefined);

  return (
    <div className="space-y-4">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex items-center justify-between"
      >
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            {showTrash ? 'Trashed Categories' : 'Categories'}
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {showTrash ? 'Restore deleted categories' : 'Manage your income and expense categories'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!showTrash && (
            <Button onClick={handleNewCategory} leftIcon={<Plus className="w-4 h-4" />}>
              New Category
            </Button>
          )}
          <Button
            variant="ghost"
            onClick={() => setShowTrash(!showTrash)}
            leftIcon={showTrash ? <RotateCcw className="w-4 h-4" /> : <Trash2 className="w-4 h-4" />}
          >
            {showTrash ? 'Back to Active' : 'View Trash'}
          </Button>
        </div>
      </motion.div>

      {error && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 px-4 py-3 rounded-lg flex items-center justify-between"
        >
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700">
            <X className="w-4 h-4" />
          </button>
        </motion.div>
      )}

      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: i * 0.05 }}
              className="animate-pulse"
            >
              <div className="bg-white dark:bg-gray-800 rounded-lg p-3 border border-gray-200 dark:border-gray-700">
                <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-40" />
              </div>
            </motion.div>
          ))}
        </div>
      ) : rootCategories.length === 0 ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-center py-12 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700"
        >
          <p className="text-gray-500 dark:text-gray-400">
            {showTrash ? 'No trashed categories' : 'No categories found'}
          </p>
          {!showTrash && (
            <Button variant="surface" className="mt-4" onClick={handleNewCategory}>
              <Plus className="w-4 h-4 mr-2" />
              Create First Category
            </Button>
          )}
        </motion.div>
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="space-y-2"
        >
          {rootCategories.map(category => renderCategory(category))}
        </motion.div>
      )}

      <Modal isOpen={isFormOpen} onClose={() => setIsFormOpen(false)} title={editingCategory ? 'Edit Category' : 'New Category'}>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Name *
            </label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g., Groceries"
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Type
            </label>
            {/* Fixed after creation: past transactions depend on it */}
            <select
              value={formData.kind}
              disabled={!!editingCategory}
              onChange={(e) =>
                setFormData({ ...formData, kind: e.target.value as Category['kind'], parent_id: undefined })
              }
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 disabled:opacity-60"
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Parent Category (optional)
            </label>
            <select
              value={formData.parent_id || ''}
              onChange={(e) => setFormData({ ...formData, parent_id: e.target.value || undefined })}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            >
              <option value="">None (Top-level)</option>
              {getChildCategories(undefined)
                .filter(c => c.kind === formData.kind && c.id !== editingCategory?.id)
                .map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>
          </div>

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setIsFormOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={editingCategory ? handleUpdate : handleCreate}
              disabled={isSubmitting}
              leftIcon={isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : undefined}
            >
              {isSubmitting ? 'Saving...' : editingCategory ? 'Update' : 'Create'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}