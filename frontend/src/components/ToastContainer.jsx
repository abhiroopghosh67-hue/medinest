import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext.jsx';

export function ToastContainer() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2">
      {toasts.map((toast) => {
        const Icon = toast.type === 'success' ? CheckCircle2 : toast.type === 'error' ? AlertCircle : Info;
        const border =
          toast.type === 'success'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
            : toast.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-line bg-card text-ink';
        return (
          <div key={toast.id} className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 shadow-card ${border}`}>
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="flex-1 text-sm font-medium">{toast.message}</p>
            <button type="button" onClick={() => dismissToast(toast.id)} className="opacity-70 hover:opacity-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
