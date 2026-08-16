import { motion } from 'framer-motion';
import {
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  Lightbulb,
} from 'lucide-react';
import { INSIGHT_TYPE_COLORS, INSIGHT_TYPE_ICONS } from '../../utils/chartColors';

interface InsightCardProps {
  type: 'spending' | 'budget_warning' | 'positive';
  title: string;
  description: string;
  data?: Record<string, unknown>;
  className?: string;
}

const ICONS = {
  spending: TrendingUp,
  budget_warning: AlertTriangle,
  positive: CheckCircle,
};

export function InsightCard({ type, title, description, className = '' }: InsightCardProps) {
  const bgColor = INSIGHT_TYPE_COLORS[type].bg;
  const borderColor = INSIGHT_TYPE_COLORS[type].border;
  const textColor = INSIGHT_TYPE_COLORS[type].text;
  const Icon = ICONS[type];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.4 }}
      className={`p-4 rounded-xl border transition-all hover:shadow-md ${
        bgColor
      } ${borderColor} ${className}`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`p-2 rounded-lg flex-shrink-0 ${bgColor} ${borderColor}`}
        >
          <Icon className={`w-5 h-5 ${textColor}`} />
        </div>
        <div className="flex-1 min-w-0">
          <h4 className={`font-semibold ${textColor}`}>{title}</h4>
          <p className={`mt-1 text-sm leading-relaxed ${textColor}/80`}>
            {description}
          </p>
        </div>
      </div>
    </motion.div>
  );
}

interface InsightsGridProps {
  insights: Array<{
    type: 'spending' | 'budget_warning' | 'positive';
    title: string;
    description: string;
    data?: Record<string, unknown>;
  }>;
  className?: string;
}

export function InsightsGrid({ insights, className = '' }: InsightsGridProps) {
  if (!insights || insights.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className={`p-6 text-center bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 ${className}`}
      >
        <Lightbulb className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
        <p className="text-gray-500 dark:text-gray-400">No insights for this period</p>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 ${className}`}
    >
      {insights.map((insight, index) => (
        <InsightCard
          key={`${insight.type}-${index}`}
          type={insight.type}
          title={insight.title}
          description={insight.description}
        />
      ))}
    </motion.div>
  );
}