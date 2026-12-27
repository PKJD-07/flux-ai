import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { isDemo } from '../../demo/demoMode';
import { useAI } from '../../hooks/useAI';
import { useLoad } from '../../hooks/useLoad';
import { aiApi } from '../../services/api';
import { Button } from '../ui/Button';
import { controlClass } from '../ui/Field';
import { captionClass } from '../ui/Panel';

// What an insight card passes along when it is clicked
export interface OpenInsight {
  description: string;
  question: string;
}

export function AskFluxChat({ month, year }: { month: number; year: number }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [insight] = useState<OpenInsight | undefined>(location.state?.insight);
  const { messages, isLoading, ask, clearMessages } = useAI(insight?.description);
  // The follow-up question is filled in, and the user decides whether to send it
  const [input, setInput] = useState(insight?.question ?? '');
  const threadRef = useRef<HTMLDivElement>(null);

  const load = useCallback(() => aiApi.suggestions(month, year), [month, year]);
  const { data: suggestions } = useLoad(load);

  // Forget it once shown, so a reload does not open it again
  useEffect(() => {
    if (location.state?.insight) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, isLoading]);

  // Takes the question as an argument: state set just before would not be updated yet
  const send = (text: string) => {
    const question = text.trim();
    if (!question || isLoading) return;
    setInput('');
    ask(question, month, year);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    send(input);
  };

  return (
    <section
      aria-label="Conversation"
      className="flex h-[70dvh] min-h-[480px] min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface lg:h-[calc(100dvh-15rem)]"
    >
      <div ref={threadRef} role="log" aria-live="polite" className="scrollbar-thin flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
        {messages.length === 0 && (
          <p className="text-sm text-ink-2">
            Ask about your income, spending, budgets, goals or repeating payments. Flux AI does the maths from your records.
          </p>
        )}

        {messages.map((message) => (
          <div key={message.id} className={`flex flex-col ${message.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[85%] rounded-lg border border-line px-4 py-3 ${
                message.role === 'user' ? 'bg-accent-soft' : 'bg-surface-el'
              }`}
            >
              <p className={`whitespace-pre-wrap break-words text-sm leading-relaxed ${message.failed ? 'text-critical' : 'text-ink'}`}>
                {message.content}
              </p>
              {message.notice && <p className="mt-2 border-t border-line pt-2 text-xs text-ink-2">{message.notice}</p>}
            </div>
            <span className="mt-1 font-mono text-[11px] text-muted">
              {message.timestamp.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
        ))}

        {isLoading && (
          <p role="status" className={`animate-pulse ${captionClass}`}>
            Flux is thinking…
          </p>
        )}
      </div>

      {/* On a phone the chips scroll, so they never crowd out the conversation */}
      {suggestions && suggestions.length > 0 && (
        <div className="scrollbar-thin flex max-h-28 shrink-0 flex-wrap gap-1.5 overflow-y-auto border-t border-line px-4 pt-3 sm:px-5 lg:max-h-none">
          {suggestions.map((question) => (
            <button
              key={question}
              type="button"
              disabled={isLoading}
              onClick={() => send(question)}
              className="rounded-full border border-line bg-surface-el px-3 py-1.5 text-left font-mono text-[11px] text-ink-2 transition-colors hover:border-line-em hover:bg-surface-hi hover:text-ink disabled:opacity-50"
            >
              {question}
            </button>
          ))}
        </div>
      )}

      <div className="p-4 pt-3 sm:px-5">
        <form onSubmit={submit} className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={500}
            aria-label="Your question"
            placeholder="Ask about your finances..."
            className={`min-w-0 flex-1 ${controlClass}`}
          />
          <Button type="submit" disabled={!input.trim()} loading={isLoading}>
            Send
          </Button>
        </form>
        <div className="mt-2 flex items-start justify-between gap-3">
          <p className="text-xs text-muted">
            {isDemo
              ? 'The demo answers only the suggested questions, from sample data. Nothing is sent anywhere.'
              : "Your question and spending totals are sent to our AI provider. Don't include personal details."}
          </p>
          {messages.length > 0 && (
            <button type="button" onClick={clearMessages} className={`shrink-0 hover:text-ink ${captionClass}`}>
              Clear chat
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
