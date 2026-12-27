import { useState, useCallback, useRef } from 'react';
import { aiApi } from '../services/api';
import type { AIExchange } from '../types';

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  notice?: string | null; // why the answer was not written by the AI
  failed?: boolean;
}

// `opening` is an insight the user clicked, shown as the first message
export function useAI(opening?: string) {
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    opening ? [{ id: 0, role: 'assistant', content: opening, timestamp: new Date() }] : []
  );
  const [isLoading, setIsLoading] = useState(false);
  const nextId = useRef(1);
  const exchanges = useRef<AIExchange[]>([]); // the last 3, so follow-ups make sense
  const chat = useRef(0); // goes up when cleared, so a late answer is dropped

  const add = useCallback((message: Omit<ChatMessage, 'id' | 'timestamp'>) => {
    const id = nextId.current++;
    setMessages((prev) => [...prev, { ...message, id, timestamp: new Date() }]);
  }, []);

  const ask = useCallback(
    async (question: string, month: number, year: number) => {
      const current = chat.current;
      add({ role: 'user', content: question });
      setIsLoading(true);
      try {
        const { data } = await aiApi.ask({ question, context_month: month, context_year: year, history: exchanges.current });
        if (current !== chat.current) return;
        add({ role: 'assistant', content: data.answer, notice: data.notice });
        exchanges.current = [...exchanges.current, { question, answer: data.answer.slice(0, 2000) }].slice(-3);
      } catch (err) {
        if (current !== chat.current) return;
        add({ role: 'assistant', content: err instanceof Error ? err.message : 'Something went wrong', failed: true });
      } finally {
        if (current === chat.current) setIsLoading(false);
      }
    },
    [add]
  );

  const clearMessages = useCallback(() => {
    chat.current += 1;
    exchanges.current = [];
    setMessages([]);
    setIsLoading(false);
  }, []);

  return { messages, isLoading, ask, clearMessages };
}
