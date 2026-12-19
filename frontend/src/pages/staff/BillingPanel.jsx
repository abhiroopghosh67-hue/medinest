import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FilePlus2,
  FileText,
  CreditCard,
  RotateCcw,
  HelpCircle,
  Download,
} from 'lucide-react';
import { DashboardShell } from '../../layouts/DashboardShell.jsx';
import { useApp } from '../../contexts/AppContext.jsx';
import { api, getApiError } from '../../services/api.js';
import { downloadInvoicePdf } from '../../services/pdfService.js';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import { CardGridSkeleton, EmptyState, ErrorState } from '../../components/Skeletons.jsx';

export function BillingPanel() {
  const { hospitalSettings, notify } = useApp();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [data, setData] = useState({ invoices: [], payments: [], refunds: [], disputes: [], razorpayConfigured: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [invForm, setInvForm] = useState({
    patientId: '',
    registrationFee: 0,
    consultationFee: 500,
    diagnosticCharges: 0,
    pharmacyCharges: 0,
    roomCharges: 0,
    nursingCharges: 0,
    procedureCharges: 0,
    otherCharges: 0,
    notes: '',
  });

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/billing/overview');
      setData(res.data);
    } catch (err) {
      setError(getApiError(err, 'Unable to load Billing dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  const createItemizedInvoice = async (e) => {
    e.preventDefault();
    try {
      await api.post('/billing/itemized-invoice', invForm);
      notify('Itemized hospital invoice generated.', 'success');
      setInvForm({
        patientId: '',
        registrationFee: 0,
        consultationFee: 500,
        diagnosticCharges: 0,
        pharmacyCharges: 0,
        roomCharges: 0,
        nursingCharges: 0,
        procedureCharges: 0,
        otherCharges: 0,
        notes: '',
      });
      await loadBilling();
      setActiveTab('invoices');
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const navItems = [
    { id: 'dashboard', label: 'Billing Dashboard', icon: LayoutDashboard },
    { id: 'create', label: 'Create Invoice', icon: FilePlus2 },
    { id: 'invoices', label: 'Patient Invoices', icon: FileText },
    { id: 'payments', label: 'Payment Tracking', icon: CreditCard },
    { id: 'refunds', label: 'Refund Management', icon: RotateCcw },
    { id: 'queries', label: 'Billing Queries', icon: HelpCircle },
  ];

  const totalCollected = data.payments.filter((p) => p.status === 'Approved').reduce((s, p) => s + Number(p.amount || 0), 0);
  const outstandingTotal = data.invoices.reduce((s, i) => s + Number(i.remainingAmount || 0), 0);

  return (
    <DashboardShell
      title={navItems.find((n) => n.id === activeTab)?.label || 'Billing Department'}
      roleLabel="Billing Department"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
    >
      {loading && data.invoices.length === 0 ? (
        <CardGridSkeleton count={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadBilling} />
      ) : (
        <>
          {activeTab === 'dashboard' && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Total Invoices', val: data.invoices.length },
                  { label: 'Verified Collected (Rs.)', val: totalCollected },
                  { label: 'Outstanding Balance (Rs.)', val: outstandingTotal },
                  { label: 'Open Billing Queries', val: data.disputes.filter((d) => d.status === 'Open').length },
                ].map((c) => (
                  <div key={c.label} className="card-surface p-4">
                    <p className="text-xs font-semibold text-ink-muted">{c.label}</p>
                    <p className="mt-2 text-2xl font-extrabold text-ink">{c.val}</p>
                  </div>
                ))}
              </div>
              <div className="card-surface p-4 text-xs text-ink-muted">
                Razorpay Test Mode Gateway: <strong>{data.razorpayConfigured ? 'Configured' : 'Awaiting Key ID & Secret in backend/.env (Manual UPI & Offline Cash/UPI Active)'}</strong>
              </div>
            </div>
          )}

          {activeTab === 'create' && (
            <form onSubmit={createItemizedInvoice} className="card-surface max-w-3xl space-y-4 p-6">
              <h2 className="text-lg font-bold text-ink">Generate Itemized Patient Invoice</h2>
              <input type="text" placeholder="Patient ID (MN-PAT-...)" className="input-field" value={invForm.patientId} onChange={(e) => setInvForm({ ...invForm, patientId: e.target.value })} required />
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                {[
                  ['registrationFee', 'Registration Fee'],
                  ['consultationFee', 'Consultation Fee'],
                  ['diagnosticCharges', 'Diagnostic Charges'],
                  ['pharmacyCharges', 'Pharmacy Charges'],
                  ['roomCharges', 'Room Charges'],
                  ['nursingCharges', 'Nursing Charges'],
                  ['procedureCharges', 'Procedure Charges'],
                  ['otherCharges', 'Other Approved Charges'],
                ].map(([key, label]) => (
                  <div key={key}>
                    <label className="mb-1 block font-semibold">{label}</label>
                    <input
                      type="number"
                      min={0}
                      className="input-field"
                      value={invForm[key]}
                      onChange={(e) => setInvForm({ ...invForm, [key]: Number(e.target.value) })}
                    />
                  </div>
                ))}
              </div>
              <input type="text" placeholder="Billing Notes" className="input-field" value={invForm.notes} onChange={(e) => setInvForm({ ...invForm, notes: e.target.value })} />
              <button type="submit" className="btn-primary text-xs">Generate Invoice</button>
            </form>
          )}

          {activeTab === 'invoices' && (
            <div className="space-y-3">
              {data.invoices.length === 0 ? (
                <EmptyState title="No invoices found" />
              ) : (
                data.invoices.map((inv) => (
                  <div key={inv.invoiceNumber} className="card-surface flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{inv.invoiceNumber} - {inv.patientNameSnapshot} ({inv.patientId})</p>
                      <p className="text-xs text-ink-muted">Total: Rs. {inv.consultationFee} | Paid: Rs. {inv.totalPaid} | Balance: Rs. {inv.remainingAmount}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={inv.paymentStatus} />
                      <button type="button" onClick={() => downloadInvoicePdf(inv, hospitalSettings)} className="btn-secondary px-3 py-1.5 text-xs">
                        <Download className="h-3.5 w-3.5" /> PDF
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'payments' && (
            <div className="space-y-2">
              {data.payments.map((p) => (
                <div key={p.paymentId} className="card-surface flex flex-wrap justify-between p-4 text-sm">
                  <span><strong>{p.paymentId}</strong> | Apt: {p.appointmentId} | Rs. {p.amount} ({p.method})</span>
                  <StatusBadge status={p.status} />
                </div>
              ))}
            </div>
          )}

          {activeTab === 'refunds' && (
            data.refunds.length === 0 ? <EmptyState title="No refunds recorded" /> : (
              <div className="space-y-2">
                {data.refunds.map((r) => (
                  <div key={r.refundId} className="card-surface flex justify-between p-4 text-sm">
                    <span>{r.refundId} ({r.appointmentId}) - Rs. {r.refundAmount}</span>
                    <StatusBadge status={r.status} />
                  </div>
                ))}
              </div>
            )
          )}

          {activeTab === 'queries' && (
            data.disputes.length === 0 ? <EmptyState title="No billing disputes raised" /> : (
              <div className="space-y-2">
                {data.disputes.map((d) => (
                  <div key={d.disputeId} className="card-surface p-4 text-sm">
                    <p className="font-bold">{d.disputeId} - Invoice {d.invoiceNumber}</p>
                    <p className="text-xs text-ink-muted">{d.reason}</p>
                  </div>
                ))}
              </div>
            )
          )}
        </>
      )}
    </DashboardShell>
  );
}
