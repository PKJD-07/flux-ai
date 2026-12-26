import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';

// Placeholder for a page that is in the menu but not built yet
export function ComingNext({ label, title }: { label: string; title: string }) {
  return (
    <>
      <PageHeader label={label} title={title} />
      <EmptyState title="Coming next" message="This page is not built yet." />
    </>
  );
}
