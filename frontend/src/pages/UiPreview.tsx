// Every shared component on one page, at /dev/ui. Dev server only: the values here are samples.
import { useState } from 'react';
import { Wallet } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Field } from '../components/ui/Field';
import { Modal } from '../components/ui/Modal';
import { Money } from '../components/ui/Money';
import { MonthPicker } from '../components/ui/MonthPicker';
import { PageHeader } from '../components/ui/PageHeader';
import { ProgressBar } from '../components/ui/ProgressBar';
import { Select } from '../components/ui/Select';
import { Skeleton } from '../components/ui/Skeleton';
import { StatCard } from '../components/ui/StatCard';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/Tabs';

const TONES = ['accent', 'income', 'expense', 'savings', 'warning', 'critical'] as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-lg font-semibold tracking-tight text-ink">{title}</h2>
      {children}
    </section>
  );
}

export default function UiPreview() {
  const [period, setPeriod] = useState({ month: 12, year: 2026 });
  const [modalOpen, setModalOpen] = useState(false);
  const [tab, setTab] = useState('one');

  return (
    <>
      <PageHeader
        label="Dev only"
        title="Components"
        caption="Sample values, not real data"
        actions={<MonthPicker {...period} onChange={(month, year) => setPeriod({ month, year })} />}
      />

      <Section title="Stat cards">
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard title="Income" tone="income" value="₹85,000.00" caption="Sample" />
          <StatCard title="Expenses" tone="expense" value="₹42,350.50" trend={{ value: '+₹1,200.00 vs last month', isPositive: false }} />
          <StatCard title="Savings" tone="savings" value="₹42,649.50" icon={<Wallet className="h-5 w-5 text-savings" />} />
        </div>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Accent</Button>
          <Button variant="surface">Surface</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="ghost">Ghost</Button>
          <Button loading>Saving</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
        </div>
      </Section>

      <Section title="Fields">
        <Card>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Name" placeholder="e.g. Emergency fund" />
            <Field label="Amount (₹)" defaultValue="-5" error="Enter an amount above zero" />
            <Select label="Category" defaultValue="food">
              <option value="food">Food</option>
              <option value="rent">Rent</option>
            </Select>
          </div>
        </Card>
      </Section>

      <Section title="Money, badges and progress">
        <Card>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Money amount="1234567.50" />
            <Money amount="85000" tone="income" signed />
            <Money amount="-2499" tone="expense" />
            <Money amount="12000" tone="savings" />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Badge>Neutral</Badge>
            {TONES.map((tone) => (
              <Badge key={tone} tone={tone}>{tone}</Badge>
            ))}
            <Badge tone="ai">AI</Badge>
          </div>
          <div className="mt-5 space-y-3">
            {TONES.map((tone, i) => (
              <ProgressBar key={tone} tone={tone} value={(i + 1) * 16} label={`${tone} sample`} />
            ))}
          </div>
        </Card>
      </Section>

      <Section title="Tabs and modal">
        <Card>
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="one">First</TabsTrigger>
              <TabsTrigger value="two">Second</TabsTrigger>
            </TabsList>
            <TabsContent value="one" className="pt-3 text-ink-2">First tab. Body text is 14px.</TabsContent>
            <TabsContent value="two" className="pt-3 text-ink-2">Second tab.</TabsContent>
          </Tabs>
          <Button variant="surface" className="mt-4" onClick={() => setModalOpen(true)}>Open modal</Button>
        </Card>
      </Section>

      <Section title="Empty state">
        <EmptyState title="No transactions yet" message="Add your first one to see it here." action={<Button>Add transaction</Button>} />
      </Section>

      <Section title="Skeleton">
        <Card>
          <Skeleton className="h-4 w-32" />
          <Skeleton className="mt-3 h-9 w-56" />
          <Skeleton className="mt-3 h-24 w-full" />
        </Card>
      </Section>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="New goal">
        <Field label="Name" placeholder="e.g. Emergency fund" />
        <div className="mt-5 flex justify-end gap-3">
          <Button variant="surface" onClick={() => setModalOpen(false)}>Cancel</Button>
          <Button onClick={() => setModalOpen(false)}>Save</Button>
        </div>
      </Modal>
    </>
  );
}
