import React, { useState } from 'react';
import { Bot, Send, X, ShieldAlert } from 'lucide-react';
import { api, getApiError } from '../services/api.js';

export function AiHealthAssistant({ embedded = false }) {
  const [open, setOpen] = useState(embedded);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Hello. I can assist with MediNest hospital departments, doctor discovery, appointment booking steps, lab tests, billing policies, and visiting hours. I do not provide medical diagnoses or prescribe medicines.',
    },
  ]);

  const askQuestion = async (e) => {
    e.preventDefault();
    if (!question.trim() || loading) return;
    const q = question.trim();
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setQuestion('');
    setLoading(true);
    try {
      const { data } = await api.post('/assistant/ask', { question: q });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: data.answer, disclaimer: data.disclaimer },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: getApiError(err, 'Assistant is temporarily unavailable. Call +91 9330186436 for hospital support.'),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const panelBody = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-line bg-primary-deep px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <Bot className="h-5 w-5" />
          <div>
            <p className="text-sm font-bold">MediNest Care Assistant</p>
            <p className="text-[11px] opacity-85">Hospital Info & Navigation Helper</p>
          </div>
        </div>
        {!embedded ? (
          <button type="button" onClick={() => setOpen(false)} className="rounded p-1 hover:bg-white/10" aria-label="Close assistant">
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-700" />
        <span>Informational only. Never replaces a doctor or emergency services (+91 9330186436).</span>
      </div>

      <div className={`flex-1 space-y-3 overflow-y-auto p-4 ${embedded ? 'max-h-[420px]' : 'max-h-80'}`}>
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`rounded-lg p-3 text-xs leading-relaxed ${
              m.role === 'user' ? 'ml-8 bg-primary text-white' : 'mr-6 border border-line bg-canvas text-ink'
            }`}
          >
            <p>{m.text}</p>
            {m.disclaimer ? <p className="mt-1.5 text-[10px] text-ink-muted">{m.disclaimer}</p> : null}
          </div>
        ))}
      </div>

      <form onSubmit={askQuestion} className="flex gap-2 border-t border-line bg-card p-3">
        <input
          type="text"
          className="input-field py-2 text-xs"
          placeholder="Ask about departments, doctors, slots, lab tests..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button type="submit" disabled={loading} className="btn-primary px-3 py-2 text-xs" aria-label="Send">
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );

  if (embedded) {
    return <div className="card-surface overflow-hidden">{panelBody}</div>;
  }

  return (
    <>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-16 right-5 z-30 flex items-center gap-2 rounded-lg border border-line bg-card px-3.5 py-2.5 text-xs font-bold text-primary-deep shadow-card hover:bg-mint"
        >
          <Bot className="h-4 w-4" />
          <span>Hospital Assistant</span>
        </button>
      ) : (
        <div className="fixed bottom-16 right-5 z-40 w-80 overflow-hidden rounded-xl border border-line bg-card shadow-card sm:w-96">
          {panelBody}
        </div>
      )}
    </>
  );
}
