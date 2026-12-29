import { Link } from 'react-router-dom';

const SECTIONS: { title: string; items: string[] }[] = [
  {
    title: 'What we store',
    items: [
      'Your name, email address and Google account ID, from Google.',
      'The date you confirmed that you are 18 or older.',
      'What you enter or import: transactions, categories, budgets, repeating payments, accounts, transfers and goals.',
      'Saved AI answers, with the question and the numbers behind them. They are reused for up to a day, and old copies are removed when a later answer is generated.',
      'A count of AI requests per day, to keep within limits.',
      'Which lessons you marked as done.',
      'Items in the trash are kept until you delete them permanently.',
    ],
  },
  {
    title: 'Sign-in',
    items: [
      'You sign in with Google. We never see or store your Google password.',
      'The sign-in page loads a script from Google, so Google knows you opened it.',
      'We set one cookie to keep you signed in for up to 7 days.',
      'Your browser also remembers your theme and date format.',
    ],
  },
  {
    title: 'What is sent to the AI provider (Groq or Google Gemini)',
    items: [
      'The question you type, and the last 3 questions and answers of that chat.',
      'Totals: income, expenses and savings for 6 months, spending by category, budgets, goals and repeating payments due soon, with category and goal names.',
      'Short sentences about your spending, savings rate, budgets, goals and upcoming payments, so they can be worded better. This happens on its own when you open a page that shows an insight.',
      'We do not send your name, email, account details, transaction descriptions or notes. Anything you type in a question, a category name or a goal name is sent, so avoid personal details there.',
    ],
  },
  {
    title: 'Other places your data passes through',
    items: [
      'The website is hosted by Vercel and the server by Render. Both see your IP address and pass your requests along.',
      'The database is hosted by Neon, which may keep backups for a short time after you delete something.',
      'We also make a weekly encrypted backup, kept on GitHub for up to 30 days. Something you delete stays in it until then.',
      'Server logs record IP addresses and errors, to fix problems and stop abuse.',
      'When something breaks, a report may go to Sentry: the kind of error and where in our code it happened. Amounts, descriptions, questions, emails and error messages are removed first.',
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
    <div className="min-h-screen p-4">
      <article className="max-w-2xl mx-auto py-8 space-y-6 text-ink-2">
        <h1 className="text-2xl font-semibold text-ink">Privacy</h1>
        {SECTIONS.map((section) => (
          <section key={section.title} className="space-y-2">
            <h2 className="text-lg font-semibold text-ink">{section.title}</h2>
            <ul className="list-disc pl-5 space-y-1">
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
        <p>
          Questions, problems or data requests:{' '}
          <a href="mailto:flux.ai.help@gmail.com" className="underline">flux.ai.help@gmail.com</a>
        </p>
        <p className="text-sm">
          <Link to="/terms" className="underline">Terms</Link>
          {' · '}
          <a href="/" className="underline">Back to Flux AI</a>
        </p>
      </article>
    </div>
  );
}
