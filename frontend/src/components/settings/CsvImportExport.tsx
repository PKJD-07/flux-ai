import { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Download, Upload, FileText, X, Check, AlertCircle, Loader2, ChevronRight, ChevronLeft } from 'lucide-react';
import { Button } from '../ui/Button';
import { importExportApi, downloadTransactionsCsv } from '../../services/api';

type FieldKey = 'date' | 'type' | 'amount' | 'category' | 'description' | 'payment_method' | 'notes';

const FIELDS: { key: FieldKey; label: string; required: boolean }[] = [
  { key: 'date', label: 'Date (DD/MM/YYYY or YYYY-MM-DD)', required: true },
  { key: 'type', label: 'Type (income/expense)', required: true },
  { key: 'amount', label: 'Amount', required: true },
  { key: 'category', label: 'Category', required: false },
  { key: 'description', label: 'Description', required: false },
  { key: 'payment_method', label: 'Payment Method', required: false },
  { key: 'notes', label: 'Notes', required: false },
];

interface ImportResult {
  inserted: number;
  total_parsed: number;
  errors: { row: number; field: string; message: string }[];
}

export function CsvImportExport() {
  const [isExportLoading, setIsExportLoading] = useState(false);
  const [importStage, setImportStage] = useState<'file' | 'preview' | 'mapping' | 'confirm'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<Record<string, string>[]>([]);
  const [rowCount, setRowCount] = useState(0);
  const [headers, setHeaders] = useState<string[]>([]);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  const handleExport = useCallback(async () => {
    setIsExportLoading(true);
    setImportError(null);
    try {
      await downloadTransactionsCsv();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to export CSV');
    } finally {
      setIsExportLoading(false);
    }
  }, []);

  const handleFileSelect = useCallback(async (file: File) => {
    setSelectedFile(file);
    setImportError(null);
    setIsImporting(true);
    try {
      const { data } = await importExportApi.previewImport(file);
      if (data.row_count === 0) {
        setImportError('That CSV file has no rows to import');
        return;
      }
      setHeaders(data.headers);
      setPreviewData(data.sample_rows);
      setRowCount(data.row_count);
      setColumnMapping(data.mapping);
      setImportStage('preview');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to preview CSV');
    } finally {
      setIsImporting(false);
    }
  }, []);

  const handleConfirmImport = useCallback(async () => {
    if (!selectedFile) return;
    setIsImporting(true);
    setImportError(null);
    try {
      const res = await importExportApi.confirmImport(selectedFile, columnMapping);
      setResult(res.data);
      setImportStage('confirm');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import CSV');
    } finally {
      setIsImporting(false);
    }
  }, [selectedFile, columnMapping]);

  const handleReset = useCallback(() => {
    setSelectedFile(null);
    setPreviewData([]);
    setRowCount(0);
    setHeaders([]);
    setColumnMapping({});
    setImportStage('file');
    setImportError(null);
    setResult(null);
  }, []);

  const goBackToPreview = () => {
    setImportError(null);
    setImportStage('preview');
  };

  const skipped = result ? result.total_parsed - result.inserted : 0;

  return (
    <div className="space-y-6">
      {importError && (
        <p className="text-sm text-red-500" role="alert">{importError}</p>
      )}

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

        {importStage === 'file' && isImporting && (
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-2">Reading file...</p>
        )}

        {importStage === 'file' && (
          <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-8 text-center">
            <FileText className="w-12 h-12 mx-auto text-gray-400 dark:text-gray-500 mb-4" />
            <p className="text-gray-600 dark:text-gray-400 mb-2">Choose a CSV file to import</p>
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
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) handleFileSelect(file);
              }}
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
                  {previewData.map((row, i) => (
                    <tr key={i} className="border-b border-gray-100 dark:border-gray-800">
                      {headers.map((h) => (
                        <td key={h} className="p-2">{row[h]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {rowCount > previewData.length && (
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 text-center">
                  Showing {previewData.length} of {rowCount} rows
                </p>
              )}
            </div>
            <div className="flex justify-end">
              <Button onClick={() => setImportStage('mapping')}>
                Next: Map Columns
              </Button>
            </div>
          </div>
        )}

        {importStage === 'mapping' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-medium text-gray-900 dark:text-gray-100">Map CSV Columns</h4>
              <Button variant="ghost" size="sm" onClick={goBackToPreview}>
                <ChevronLeft className="w-4 h-4 mr-1" />
                Back
              </Button>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Match each field to a column from your CSV. A blank or unknown category goes to "Other". Recurring settings are not imported.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {FIELDS.map(({ key, label, required }) => (
                <div key={key}>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    {label} {required && <span className="text-red-500">*</span>}
                  </label>
                  <select
                    value={columnMapping[key] || ''}
                    onChange={(e) => setColumnMapping({ ...columnMapping, [key]: e.target.value })}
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
              <Button variant="ghost" onClick={goBackToPreview}>
                <ChevronLeft className="w-4 h-4 mr-1" />
                Back
              </Button>
              <Button
                onClick={handleConfirmImport}
                disabled={isImporting || !columnMapping.date || !columnMapping.type || !columnMapping.amount}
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
            <div
              className={`w-16 h-16 mx-auto mb-4 rounded-full flex items-center justify-center ${
                skipped ? 'bg-amber-100 dark:bg-amber-900/30' : 'bg-green-100 dark:bg-green-900/30'
              }`}
            >
              {skipped ? (
                <AlertCircle className="w-8 h-8 text-amber-600 dark:text-amber-400" />
              ) : (
                <Check className="w-8 h-8 text-green-600 dark:text-green-400" />
              )}
            </div>
            <h4 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-2">
              {result?.inserted ? 'Import finished' : 'Nothing was imported'}
            </h4>
            <p className="text-gray-600 dark:text-gray-400 mb-6">
              {result?.inserted} of {result?.total_parsed} rows imported
              {skipped > 0 && `, ${skipped} skipped`}
            </p>
            {result && result.errors.length > 0 && (
              <ul className="text-sm text-left text-red-500 max-h-40 overflow-auto mb-6">
                {result.errors.map((e) => (
                  <li key={`${e.row}-${e.field}`}>
                    Row {e.row}, {e.field}: {e.message}
                  </li>
                ))}
              </ul>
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