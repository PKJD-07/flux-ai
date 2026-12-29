import { Link } from 'react-router-dom';

export function Terms() {
  return (
    <div className="min-h-screen p-4">
      <article className="max-w-2xl mx-auto py-8 space-y-4 text-ink-2">
        <h1 className="text-2xl font-semibold text-ink">Terms</h1>
        <p>
          Flux AI is an educational tool for tracking your money. It is not financial, tax or investment advice.
          Talk to a qualified adviser before making important decisions.
        </p>
        <p>AI answers can be wrong. Check the numbers yourself before relying on them.</p>
        <p>Flux AI is provided as it is, with no promise that it will always be available or free of mistakes.</p>
        <p>You must be 18 or older to use it. Please do not try to reach other people's data or overload the service.</p>
        <p>You can stop using it and delete your account at any time from Settings.</p>
        <p>
          Questions, problems or data requests:{' '}
          <a href="mailto:flux.ai.help@gmail.com" className="underline">flux.ai.help@gmail.com</a>
        </p>
        <p className="text-sm">
          <Link to="/privacy" className="underline">Privacy</Link>
          {' · '}
          <a href="/" className="underline">Back to Flux AI</a>
        </p>
      </article>
    </div>
  );
}
