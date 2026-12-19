import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  TestTube2,
  Activity,
  Upload,
  CheckCircle2,
  History,
} from 'lucide-react';
import { DashboardShell } from '../../layouts/DashboardShell.jsx';
import { useApp } from '../../contexts/AppContext.jsx';
import { api, getApiError } from '../../services/api.js';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import { CardGridSkeleton, EmptyState, ErrorState } from '../../components/Skeletons.jsx';

export function LabPanel() {
  const { notify } = useApp();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [bookings, setBookings] = useState([]);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [reportForm, setReportForm] = useState({
    labBookingId: '',
    summary: '',
    observations: '',
    reportImageInput: '',
    verifyAndPublish: true,
  });

  const loadLab = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [bRes, rRes] = await Promise.all([api.get('/lab/bookings'), api.get('/lab/reports')]);
      setBookings(bRes.data.bookings || []);
      setReports(rRes.data.reports || []);
    } catch (err) {
      setError(getApiError(err, 'Unable to load Laboratory dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLab();
  }, [loadLab]);

  const updateStatus = async (bookingId, status) => {
    try {
      await api.patch(`/lab/bookings/${bookingId}/status`, { status });
      notify(`Test status updated to ${status}.`, 'success');
      await loadLab();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const publishReport = async (e) => {
    e.preventDefault();
    try {
      await api.post('/lab/reports', reportForm);
      notify('Diagnostic report saved.', 'success');
      setReportForm({ labBookingId: '', summary: '', observations: '', reportImageInput: '', verifyAndPublish: true });
      await loadLab();
      setActiveTab('history');
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const navItems = [
    { id: 'dashboard', label: 'Lab Dashboard', icon: LayoutDashboard },
    { id: 'requests', label: 'Test Requests', icon: ClipboardList },
    { id: 'collection', label: 'Sample Collection', icon: TestTube2 },
    { id: 'processing', label: 'Processing Queue', icon: Activity },
    { id: 'upload', label: 'Upload Reports', icon: Upload },
    { id: 'verify', label: 'Report Verification', icon: CheckCircle2 },
    { id: 'history', label: 'Test History', icon: History },
  ];

  const renderBookingList = (list) =>
    list.length === 0 ? (
      <EmptyState title="No diagnostic requests in this stage" />
    ) : (
      <div className="space-y-3">
        {list.map((b) => (
          <div key={b.labBookingId} className="card-surface flex flex-wrap items-center justify-between gap-4 p-4 text-sm">
            <div>
              <p className="font-bold text-ink">{b.labBookingId} - {b.testName}</p>
              <p className="text-xs text-ink-muted">
                Patient: {b.patientName} ({b.patientId}) | Scheduled: {b.scheduledDate} |{' '}
                {b.homeSampleCollection ? `Home Collection (${b.collectionAddress})` : 'In-Hospital Lab'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={b.status} />
              <select
                className="input-field w-44 py-1.5 text-xs"
                value={b.status}
                onChange={(e) => updateStatus(b.labBookingId, e.target.value)}
              >
                {['Requested', 'Scheduled', 'Sample Collected', 'Processing', 'Verification Pending', 'Completed', 'Cancelled'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setReportForm({ ...reportForm, labBookingId: b.labBookingId });
                  setActiveTab('upload');
                }}
                className="btn-primary px-3 py-1.5 text-xs"
              >
                Upload Report
              </button>
            </div>
          </div>
        ))}
      </div>
    );

  return (
    <DashboardShell
      title={navItems.find((n) => n.id === activeTab)?.label || 'Laboratory Staff'}
      roleLabel="Laboratory Staff"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
    >
      {loading && bookings.length === 0 ? (
        <CardGridSkeleton count={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadLab} />
      ) : (
        <>
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Total Requests', val: bookings.length },
                  { label: 'Sample Collection Pending', val: bookings.filter((b) => ['Requested', 'Scheduled'].includes(b.status)).length },
                  { label: 'Processing', val: bookings.filter((b) => b.status === 'Processing').length },
                  { label: 'Published Reports', val: reports.filter((r) => r.verificationStatus === 'Verified').length },
                ].map((c) => (
                  <div key={c.label} className="card-surface p-4">
                    <p className="text-xs font-semibold text-ink-muted">{c.label}</p>
                    <p className="mt-2 text-2xl font-extrabold text-ink">{c.val}</p>
                  </div>
                ))}
              </div>
              {renderBookingList(bookings.slice(0, 8))}
            </div>
          )}

          {activeTab === 'requests' && renderBookingList(bookings)}
          {activeTab === 'collection' && renderBookingList(bookings.filter((b) => ['Requested', 'Scheduled', 'Sample Collected'].includes(b.status)))}
          {activeTab === 'processing' && renderBookingList(bookings.filter((b) => ['Sample Collected', 'Processing', 'Verification Pending'].includes(b.status)))}

          {activeTab === 'upload' && (
            <form onSubmit={publishReport} className="card-surface max-w-2xl space-y-4 p-6">
              <h2 className="text-lg font-bold text-ink">Upload & Verify Diagnostic Report</h2>
              <select
                className="input-field"
                value={reportForm.labBookingId}
                onChange={(e) => setReportForm({ ...reportForm, labBookingId: e.target.value })}
                required
              >
                <option value="">Select Lab Booking</option>
                {bookings.map((b) => (
                  <option key={b.labBookingId} value={b.labBookingId}>
                    {b.labBookingId} - {b.patientName} ({b.testName})
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Diagnostic Summary (e.g., Normal CBC values)"
                className="input-field"
                value={reportForm.summary}
                onChange={(e) => setReportForm({ ...reportForm, summary: e.target.value })}
                required
              />
              <textarea
                rows={4}
                placeholder="Detailed Laboratory Observations"
                className="input-field"
                value={reportForm.observations}
                onChange={(e) => setReportForm({ ...reportForm, observations: e.target.value })}
              />
              <input
                type="text"
                placeholder="Report Image / IMGBB Embed Code or HTTPS URL (Optional)"
                className="input-field"
                value={reportForm.reportImageInput}
                onChange={(e) => setReportForm({ ...reportForm, reportImageInput: e.target.value })}
              />
              <label className="flex items-center gap-2 text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={reportForm.verifyAndPublish}
                  onChange={(e) => setReportForm({ ...reportForm, verifyAndPublish: e.target.checked })}
                />
                Approve & Publish Report to Patient immediately
              </label>
              <button type="submit" className="btn-primary text-xs">Save Diagnostic Report</button>
            </form>
          )}

          {(activeTab === 'verify' || activeTab === 'history') && (
            <div className="space-y-3">
              {reports.length === 0 ? (
                <EmptyState title="No lab reports uploaded yet" />
              ) : (
                reports.map((r) => (
                  <div key={r.labReportId} className="card-surface p-4 text-sm">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-bold text-ink">{r.labReportId} - {r.testName} ({r.patientName})</span>
                      <StatusBadge status={r.verificationStatus === 'Verified' ? 'Completed' : 'Pending'} />
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">{r.summary}</p>
                    {r.observations ? <p className="mt-1 text-xs">{r.observations}</p> : null}
                    {r.reportUrl ? (
                      <a href={r.reportUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs font-semibold text-primary-deep underline">
                        Open Attached Report Image
                      </a>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
    </DashboardShell>
  );
}
