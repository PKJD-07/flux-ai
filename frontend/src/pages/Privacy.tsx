import { Link } from 'react-router-dom';

const SECTIONS: { title: string; items: string[] }[] = [
  {
    title: 'What we store',
    items: [
      'Your name, email address and Google account ID, from Google.',
      'The date you confirmed that you are 18 or older.',
      'What you enter or import: transactions, categories, budgets and repeating payments.',
      'Saved AI answers, with the question and the numbers behind them. They are reused for up to a day, and old copies are removed when a later answer is generated.',
      'A count of AI requests per day, to keep within limits.',
      'Items in the trash are kept until you delete them permanently.',
    ],
  },
  {
    title: 'Sign-in',
    items: [
      'You sign in with Google. We never see or store your Google password.',
      'The sign-in page loads a script from Google, so Google knows you opened it.',
      'We set one cookie to keep you signed in for up to 7 days.',
      'Your browser also remembers your theme and the month you were looking at.',
    ],
  },
  {
    title: 'What is sent to the AI provider (Groq)',
    items: [
      'The question you type.',
      'Totals for the month: income, expenses, savings and spending per category, with category names.',
      'Short sentences about your spending and budgets, including budget amounts, so they can be worded better. This happens on its own when you open the dashboard.',
      'We do not send your name, email, individual transactions, descriptions or notes. Anything you type in a question or a category name is sent, so avoid personal details there.',
    ],
  },
  {
    title: 'Other places your data passes through',
    items: [
      'The database is hosted by Neon, which may keep backups for a short time after you delete something.',
      'Server logs record IP addresses and errors, to fix problems and stop abuse.',
    ],
  },
  {
    title: 'Download or delete your data',
    items: [
      'Go to Settings, then Account. You can download everything as a JSON file.',
      'To delete your account, type DELETE there and confirm. This permanently removes your data and cannot be undone.',
    ],
  },
];

export function Privacy() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4">
      <article className="max-w-2xl mx-auto py-8 space-y-6 text-gray-700 dark:text-gray-300">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Privacy</h1>
        {SECTIONS.map((section) => (
          <section key={section.title} className="space-y-2">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{section.title}</h2>
            <ul className="list-disc pl-5 space-y-1">
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
        <p className="text-sm">
          <Link to="/terms" className="underline">Terms</Link>
          {' · '}
          <Link to="/" className="underline">Back to Flux AI</Link>
        </p>
      </article>
    </div>
  );
}
