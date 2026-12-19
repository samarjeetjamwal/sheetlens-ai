import { useRef, useState } from 'react';
import { Send, Loader2, Sparkles } from 'lucide-react';
import type { ChatMessage, ParsedWorkbook } from '../types/workbook';
import { buildCompactPayload } from '../utils/workbookParser';

interface AnalystChatProps {
  workbook: ParsedWorkbook;
  messages: ChatMessage[];
  onMessagesChange: (updater: (prev: ChatMessage[]) => ChatMessage[]) => void;
  onSelectSheet: (sheetName: string) => void;
}

export function AnalystChat({
  workbook,
  messages,
  onMessagesChange,
  onSelectSheet,
}: AnalystChatProps) {
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const suggestedPrompts = [
    `Which expense category represents the largest share of spend?`,
    workbook.reconciliationAlerts.length > 0
      ? `Explain the ${workbook.reconciliationAlerts[0].title.toLowerCase()}.`
      : `Summarize the financial health and key risks across all worksheets.`,
    `Compare performance across the primary sheets in ${workbook.fileName}.`,
    `What anomalies or missing values should I audit before presenting to leadership?`,
  ];

  const sendQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || isSending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: question,
      timestamp: new Date().toISOString(),
    };

    onMessagesChange((prev) => [...prev, userMsg]);
    setInput('');
    setIsSending(true);

    try {
      const compactWorkbook = buildCompactPayload(workbook);
      const historyPayload = messages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          history: historyPayload,
          workbook: compactWorkbook,
        }),
      });

      const data = (await res.json()) as {
        answer?: string;
        referencedSheets?: string[];
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || 'AI Analyst request failed.');
      }

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.answer || 'No response returned.',
        referencedSheets: data.referencedSheets ?? [],
        timestamp: new Date().toISOString(),
      };
      onMessagesChange((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errMsg: ChatMessage = {
        id: `e-${Date.now()}`,
        role: 'assistant',
        content:
          err instanceof Error
            ? err.message
            : 'Unable to reach the AI Analyst right now. Please try again.',
        timestamp: new Date().toISOString(),
        isError: true,
      };
      onMessagesChange((prev) => [...prev, errMsg]);
    } finally {
      setIsSending(false);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl flex flex-col h-[calc(100vh-12rem)] min-h-[520px] overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Ask Your Workbook
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Grounded in parsed schemas, pre-computed metrics, and sample rows from {workbook.sheetCount} sheets
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => onMessagesChange(() => [])}
            className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer whitespace-nowrap"
          >
            Clear Conversation
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center max-w-xl mx-auto text-center space-y-6">
            <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Ask any question about {workbook.fileName}
              </h3>
              <p className="text-sm text-slate-500 mt-1">
                Every answer cites exact figures and worksheets from your uploaded workbook.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-2.5 w-full text-left">
              {suggestedPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendQuestion(prompt)}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 hover:bg-slate-100 hover:border-slate-300 text-xs text-slate-700 leading-relaxed transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-slate-900 text-white'
                      : msg.isError
                      ? 'bg-rose-50 border border-rose-200 text-rose-800'
                      : 'bg-slate-50 border border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{msg.content}</div>
                  {msg.referencedSheets && msg.referencedSheets.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-slate-200/70 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>Sources:</span>
                      {msg.referencedSheets.map((sName) => (
                        <button
                          key={sName}
                          type="button"
                          onClick={() => onSelectSheet(sName)}
                          className="text-indigo-600 hover:text-indigo-800 font-medium underline underline-offset-2 cursor-pointer"
                        >
                          {sName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {isSending && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-600">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-600" aria-hidden="true" />
                  Analyzing workbook metrics...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </>
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-4 border-t border-slate-100 bg-slate-50/60">
        <div className="flex items-center gap-2">
          <label htmlFor="analyst-chat-input" className="sr-only">
            Ask a question about your workbook
          </label>
          <input
            id="analyst-chat-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about revenue trends, outliers, budget variances, or cross-sheet links..."
            disabled={isSending}
            className="flex-1 px-4 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 transition-colors disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={isSending || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
