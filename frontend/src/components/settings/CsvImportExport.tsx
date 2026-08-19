import { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Download, Upload, FileText, X, Check, AlertCircle, Loader2, ChevronRight, ChevronLeft } from 'lucide-react';
import { Button } from '../ui/Button';
import { importExportApi } from '../../services/api';
import { formatINR } from '../../utils/format';
import { format } from 'date-fns';

interface PreviewRow {
  date: string;
  type: 'income' | 'expense';
  amount: string;
  category: string;
  description: string;
  payment_method?: string;
  notes?: string;
  is_recurring?: boolean;
  recurring_frequency?: string;
  errors?: string[];
}

interface ColumnMapping {
  date: string;
  type: string;
  amount: string;
  category: string;
  description: string;
  payment_method?: string;
  notes?: string;
  is_recurring?: string;
  recurring_frequency?: string;
}

const DEFAULT_MAPPING: ColumnMapping = {
  date: 'date',
  type: 'type',
  amount: 'amount',
  category: 'category',
  description: 'description',
  payment_method: 'payment_method',
  notes: 'notes',
  is_recurring: 'is_recurring',
  recurring_frequency: 'recurring_frequency',
};

export function CsvImportExport() {
  const [isExportLoading, setIsExportLoading] = useState(false);
  const [importStage, setImportStage] = useState<'file' | 'preview' | 'mapping' | 'confirm'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<PreviewRow[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [columnMapping, setColumnMapping] = useState<ColumnMapping>(DEFAULT_MAPPING);
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState(false);
  const [importedCount, setImportedCount] = useState(0);

  const handleExport = useCallback(async () => {
    setIsExportLoading(true);
    setImportError(null);
    try {
      const res = await importExportApi.exportCsv({});
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      link.setAttribute('download', `transactions-${format(new Date(), 'yyyy-MM-dd')}.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to export CSV');
    } finally {
      setIsExportLoading(false);
    }
  }, []);

  const handleFileSelect = useCallback((file: File) => {
    setSelectedFile(file);
    setImportError(null);
    setImportStage('preview');
  }, []);

  const handlePreview = useCallback(async () => {
    if (!selectedFile) return;
    setIsImporting(true);
    setImportError(null);
    try {
      const res = await importExportApi.previewImport(selectedFile);
      const data = res.data;
      setHeaders(data.headers || []);
      setPreviewData(data.rows || []);
      setColumnMapping({
        ...DEFAULT_MAPPING,
        ...Object.fromEntries(
          Object.entries(DEFAULT_MAPPING).map(([key]) => [
            key,
            data.headers?.find((h: string) => h.toLowerCase().includes(key.toLowerCase())) || DEFAULT_MAPPING[key as keyof ColumnMapping],
          ])
        ),
      });
      setImportStage('mapping');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to preview CSV');
    } finally {
      setIsImporting(false);
    }
  }, [selectedFile]);

  const handleConfirmImport = useCallback(async () => {
    if (!selectedFile) return;
    setIsImporting(true);
    setImportError(null);
    try {
      const mappingRecord: Record<string, string> = { ...columnMapping };
      const res = await importExportApi.confirmImport(selectedFile, mappingRecord);
      setImportedCount(res.data.imported || 0);
      setImportStage('confirm');
      setImportSuccess(true);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import CSV');
      setImportSuccess(false);
    } finally {
      setIsImporting(false);
    }
  }, [selectedFile, columnMapping]);

  const handleReset = useCallback(() => {
    setSelectedFile(null);
    setPreviewData([]);
    setHeaders([]);
    setColumnMapping(DEFAULT_MAPPING);
    setImportStage('file');
    setImportError(null);
    setImportSuccess(false);
    setImportedCount(0);
  }, []);

  const updateMapping = (field: keyof ColumnMapping, value: string) => {
    setColumnMapping(prev => ({ ...prev, [field]: value }));
  };

  const getTypeColor = (type: 'income' | 'expense') => {
    return type === 'income' ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400';
  };

  return (
    <div className="space-y-6">
      {/* Export Section */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white dark:bg-gray-800 rounded-xl p-6 border border-gray-200 dark:border-gray-700"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Export Transactions</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
              Download your transactions as a CSV file for backup or analysis
            </p>
          </div>
          <Button
            onClick={handleExport}
            disabled={isExportLoading}
            leftIcon={<Download className="w-4 h-4" />}
          >
            {isExportLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              'Export CSV'
            )}
          </Button>
        </div>
      </motion.div>

      {/* Import Section */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="bg-white dark:bg-gray-800 rounded-xl p-6 border border-gray-200 dark:border-gray-700"
      >
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Import Transactions</h3>

        {importStage === 'file' && (
          <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-8 text-center">
            <FileText className="w-12 h-12 mx-auto text-gray-400 dark:text-gray-500 mb-4" />
            <p className="text-gray-600 dark:text-gray-400 mb-2">Drag and drop a CSV file or click to browse</p>
            <p className="text-sm text-gray-500 dark:text-gray-500 mb-4">Supports date, type, amount, category, description, payment_method, notes</p>
            <Button variant="outline" onClick={() => document.getElementById('csv-import')?.click()}>
              <Upload className="w-4 h-4 mr-2" />
              Choose File
            </Button>
            <input
              id="csv-import"
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
            />
          </div>
        )}

        {importStage === 'preview' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-medium text-gray-900 dark:text-gray-100">Preview: {selectedFile?.name}</h4>
              <Button variant="ghost" size="sm" onClick={handleReset}>
                <X className="w-4 h-4 mr-1" />
                Cancel
              </Button>
            </div>
            <div className="bg-gray-50 dark:bg-gray-700/50 rounded-lg p-4 max-h-60 overflow-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700">
                    {headers.map((h) => (
                      <th key={h} className="text-left p-2 font-medium text-gray-600 dark:text-gray-400">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewData.slice(0, 5).map((row, i) => (
                    <tr key={i} className="border-b border-gray-100 dark:border-gray-800">
                      <td className="p-2">{row.date}</td>
                      <td className="p-2">
                        <span className={`px-2 py-0.5 text-xs rounded ${getTypeColor(row.type)} bg-transparent`}>
                          {row.type}
                        </span>
                      </td>
                      <td className="p-2">{formatINR(parseFloat(row.amount))}</td>
                      <td className="p-2">{row.category}</td>
                      <td className="p-2">{row.description}</td>
                      <td className="p-2">{row.payment_method || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {previewData.length > 5 && (
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 text-center">
                  Showing 5 of {previewData.length} rows
                </p>
              )}
            </div>
            <div className="flex justify-end">
              <Button onClick={handlePreview} disabled={isImporting} leftIcon={<Loader2 className="w-4 h-4 animate-spin" />}>
                {isImporting ? 'Analyzing...' : 'Next: Map Columns'}
              </Button>
            </div>
          </div>
        )}

        {importStage === 'mapping' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-medium text-gray-900 dark:text-gray-100">Map CSV Columns</h4>
              <Button variant="ghost" size="sm" onClick={() => setImportStage('preview')}>
                <ChevronLeft className="w-4 h-4 mr-1" />
                Back
              </Button>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Match each required field to a column from your CSV
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { key: 'date', label: 'Date *', required: true },
                { key: 'type', label: 'Type (income/expense) *', required: true },
                { key: 'amount', label: 'Amount *', required: true },
                { key: 'category', label: 'Category *', required: true },
                { key: 'description', label: 'Description *', required: true },
                { key: 'payment_method', label: 'Payment Method', required: false },
                { key: 'notes', label: 'Notes', required: false },
                { key: 'is_recurring', label: 'Is Recurring', required: false },
                { key: 'recurring_frequency', label: 'Recurring Frequency', required: false },
              ].map(({ key, label, required }) => (
                <div key={key}>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    {label} {required && <span className="text-red-500">*</span>}
                  </label>
                  <select
                    value={columnMapping[key as keyof ColumnMapping]}
                    onChange={(e) => updateMapping(key as keyof ColumnMapping, e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  >
                    <option value="">-- Select column --</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setImportStage('preview')}>
                <ChevronLeft className="w-4 h-4 mr-1" />
                Back
              </Button>
              <Button
                onClick={handleConfirmImport}
                disabled={isImporting || !columnMapping.date || !columnMapping.type || !columnMapping.amount || !columnMapping.category || !columnMapping.description}
                leftIcon={isImporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4" />}
              >
                {isImporting ? 'Importing...' : 'Import Transactions'}
              </Button>
            </div>
          </div>
        )}

        {importStage === 'confirm' && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center py-8"
          >
            {importSuccess ? (
              <>
                <div className="w-16 h-16 mx-auto mb-4 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center">
                  <Check className="w-8 h-8 text-green-600 dark:text-green-400" />
                </div>
                <h4 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-2">Import Successful!</h4>
                <p className="text-gray-600 dark:text-gray-400 mb-6">
                  {importedCount} transaction{importedCount !== 1 ? 's' : ''} imported successfully
                </p>
              </>
            ) : (
              <>
                <div className="w-16 h-16 mx-auto mb-4 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center">
                  <AlertCircle className="w-8 h-8 text-red-600 dark:text-red-400" />
                </div>
                <h4 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-2">Import Failed</h4>
                <p className="text-gray-600 dark:text-gray-400 mb-6">{importError}</p>
              </>
            )}
            <div className="flex justify-center gap-3">
              <Button variant="outline" onClick={handleReset}>
                Import Another File
              </Button>
              <Button onClick={handleReset}>
                Done
              </Button>
            </div>
          </motion.div>
        )}
      </motion.div>
    </div>
  );
}