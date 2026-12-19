import React from 'react';

const STYLE_MAP = {
  Confirmed: 'bg-mint text-primary-deep border-mint-strong',
  Completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Finalized: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Paid (100%)': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Processed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Resolved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Waiting: 'bg-sky-50 text-sky-800 border-sky-200',
  'Checked In': 'bg-sky-50 text-sky-800 border-sky-200',
  Called: 'bg-teal-100 text-primary-deep border-teal-300',
  'In Consultation': 'bg-teal-100 text-primary-deep border-teal-300',
  'Slot Reserved': 'bg-amber-50 text-amber-800 border-amber-200',
  'Pending Payment': 'bg-amber-50 text-amber-800 border-amber-200',
  'Pending Verification': 'bg-amber-50 text-amber-800 border-amber-200',
  'Pending Admin Processing': 'bg-amber-50 text-amber-800 border-amber-200',
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  'Partial (50% Verified)': 'bg-amber-50 text-amber-800 border-amber-200',
  Draft: 'bg-amber-50 text-amber-800 border-amber-200',
  Cancelled: 'bg-red-50 text-red-700 border-red-200',
  Rejected: 'bg-red-50 text-red-700 border-red-200',
  Unpaid: 'bg-red-50 text-red-700 border-red-200',
  inactive: 'bg-slate-100 text-slate-600 border-slate-200',
  active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

export function StatusBadge({ status }) {
  const cls = STYLE_MAP[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {status || 'Unknown'}
    </span>
  );
}
