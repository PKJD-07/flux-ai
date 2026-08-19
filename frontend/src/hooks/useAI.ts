import { useState, useCallback, useRef } from 'react';
import { aiApi } from '../services/api';
import type { AIAskRequest, AIAskResponse } from '../types';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  isLoading?: boolean;
}

export function useAI() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messageIdRef = useRef(0);

  const addMessage = useCallback((message: ChatMessage) => {
    setMessages((prev: ChatMessage[]) => [...prev, message]);
  }, []);

  const updateMessage = useCallback((id: string, content: string, isLoading = false) => {
    setMessages((prev: ChatMessage[]) =>
      prev.map((msg: ChatMessage) => (msg.id === id ? { ...msg, content, isLoading } : msg))
    );
  }, []);

  const generateId = useCallback((prefix: string) => {
    messageIdRef.current += 1;
    return `${prefix}-${Date.now()}-${messageIdRef.current}`;
  }, []);

  const ask = useCallback(
    async (question: string, month: number, year: number) => {
      if (!question.trim()) return;

      setError(null);
      const userMessage: ChatMessage = {
        id: generateId('user'),
        role: 'user',
        content: question,
        timestamp: new Date(),
      };

      const assistantId = generateId('assistant');
      const assistantMessage: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        timestamp: new Date(),
        isLoading: true,
      };

      setMessages((prev: ChatMessage[]) => [...prev, userMessage, assistantMessage]);
      setIsLoading(true);

      try {
        const request: AIAskRequest = {
          question,
          context_month: month,
          context_year: year,
        };
        const res = await aiApi.ask(request);
        const data: AIAskResponse = res.data;
        updateMessage(assistantId, data.answer, false);
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Failed to get response';
        setError(errorMessage);
        updateMessage(
          assistantId,
          'Sorry, I encountered an error. Please try again.',
          false
        );
      } finally {
        setIsLoading(false);
      }
    },
    [generateId, updateMessage]
  );

  const clearMessages = useCallback(() => {
    setMessages([]);
    setError(null);
  }, []);

  return {
    messages,
    isLoading,
    error,
    ask,
    addMessage,
    updateMessage,
    clearMessages,
  };
}
