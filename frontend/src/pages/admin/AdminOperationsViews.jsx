import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Database, Archive, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { api, getApiError } from '../../services/api.js';
import { useApp } from '../../contexts/AppContext.jsx';
import { downloadSummaryReportPdf } from '../../services/pdfService.js';
import { exportRowsToExcel, exportJsonDownload } from '../../services/exportService.js';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import { EmptyState, TableSkeleton } from '../../components/Skeletons.jsx';

export function AdminReportsView() {
  const { notify } = useApp();
  const [reportType, setReportType] = useState('daily_summary');
  const [rangePreset, setRangePreset] = useState('monthly');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadReport = async () => {
    setLoading(true);
    try {
      const now = new Date();
      let s = startDate;
      let e = endDate;
      if (rangePreset === 'daily') {
        s = now.toISOString().slice(0, 10);
        e = s;
      } else if (rangePreset === 'weekly') {
        const w = new Date(now.getTime() - 7 * 86400000);
        s = w.toISOString().slice(0, 10);
        e = now.toISOString().slice(0, 10);
      } else if (rangePreset === 'monthly') {
        const m = new Date(now.getTime() - 30 * 86400000);
        s = m.toISOString().slice(0, 10);
        e = now.toISOString().slice(0, 10);
      }
      const res = await api.get(`/admin/reports/data?startDate=${s}&endDate=${e}`);
      setData(res.data);
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [rangePreset]);

  const buildRows = () => {
    if (!data) return { title: 'Report', cols: [], rows: [], raw: [] };
    switch (reportType) {
      case 'patients':
        return {
          title: 'Patient Details Report',
          cols: ['Patient ID', 'Name', 'Mobile', 'Gender', 'Registered'],
          rows: data.patients.map((p) => [p.patientId, p.fullName, p.mobile, p.gender, (p.createdAt || '').slice(0, 10)]),
          raw: data.patients,
        };
      case 'payments':
      case 'revenue':
        return {
          title: 'Payment & Revenue Report',
          cols: ['Payment ID', 'Appointment', 'Amount', 'Method', 'Status', 'Date'],
          rows: data.payments.map((p) => [p.paymentId, p.appointmentId, p.amount, p.method, p.status, (p.createdAt || '').slice(0, 10)]),
          raw: data.payments,
        };
      case 'refunds':
        return {
          title: 'Refund Report',
          cols: ['Refund ID', 'Appointment', 'Original', 'Refund (90%)', 'Status'],
          rows: data.refunds.map((r) => [r.refundId, r.appointmentId, r.originalPaid, r.refundAmount, r.status]),
          raw: data.refunds,
        };
      case 'prescriptions':
        return {
          title: 'Prescription Report',
          cols: ['Prescription ID', 'Patient', 'Doctor', 'Diagnosis', 'Status'],
          rows: data.prescriptions.map((rx) => [rx.prescriptionId, rx.patientName, rx.doctorName, rx.diagnosis, rx.status]),
          raw: data.prescriptions,
        };
      case 'receptionist_activity':
        return {
          title: 'Receptionist Activity Report',
          cols: ['Activity ID', 'Receptionist', 'Action', 'Patient ID', 'Date'],
          rows: data.receptionistActivity.map((a) => [a.activityId, a.receptionistName, a.action, a.patientId, a.date]),
          raw: data.receptionistActivity,
        };
      default:
        return {
          title: 'Appointments Report',
          cols: ['Appointment ID', 'Patient', 'Doctor', 'Date', 'Status', 'Payment'],
          rows: data.appointments.map((a) => [a.appointmentId, a.patientName, a.doctorName, a.date, a.status, a.paymentStatus]),
          raw: data.appointments,
        };
    }
  };

  const report = buildRows();

  return (
    <div className="space-y-6">
      <div className="card-surface flex flex-wrap items-end justify-between gap-4 p-5">
        <div className="flex flex-wrap gap-3">
          <div>
            <label className="mb-1 block text-xs font-semibold">Report Type</label>
            <select className="input-field w-64" value={reportType} onChange={(e) => setReportType(e.target.value)}>
              <option value="daily_summary">Daily / Combined Appointments</option>
              <option value="patients">Patient Registration & Details</option>
              <option value="payments">Payment Report</option>
              <option value="revenue">Revenue Summary</option>
              <option value="refunds">Refund Report</option>
              <option value="prescriptions">Prescription Report</option>
              <option value="receptionist_activity">Receptionist Activity Report</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Date Range</label>
            <select className="input-field w-40" value={rangePreset} onChange={(e) => setRangePreset(e.target.value)}>
              <option value="daily">Today (Daily)</option>
              <option value="weekly">Last 7 Days</option>
              <option value="monthly">Last 30 Days</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>
          {rangePreset === 'custom' ? (
            <>
              <input type="date" className="input-field w-40" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              <input type="date" className="input-field w-40" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              <button type="button" onClick={loadReport} className="btn-secondary text-xs">Apply</button>
            </>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              downloadSummaryReportPdf(report.title, report.cols, report.rows, `medinest-${reportType}.pdf`);
              notify('PDF report generated.', 'success');
            }}
            className="btn-secondary text-xs"
          >
            <Download className="h-4 w-4" /> Export PDF
          </button>
          <button
            type="button"
            onClick={() => {
              exportRowsToExcel(report.raw, report.title, `medinest-${reportType}.xlsx`);
              notify('Excel (.xlsx) report exported.', 'success');
            }}
            className="btn-primary text-xs"
          >
            <FileSpreadsheet className="h-4 w-4" /> Export Excel (.xlsx)
          </button>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={5} />
      ) : report.rows.length === 0 ? (
        <EmptyState title="No records match this report filter" />
      ) : (
        <div className="card-surface overflow-x-auto p-4">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line text-ink-muted">
                {report.cols.map((c) => <th key={c} className="py-2.5 pr-4 font-bold">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {report.rows.slice(0, 100).map((row, idx) => (
                <tr key={idx} className="border-b border-line/60">
                  {row.map((cell, ci) => <td key={ci} className="py-2.5 pr-4">{String(cell ?? '-')}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminBackupsView() {
  const { notify, hospitalSettings } = useApp();
  const [logs, setLogs] = useState({ backupLogs: [], exportLogs: [] });
  const [exporting, setExporting] = useState(false);

  const loadLogs = async () => {
    try {
      const { data } = await api.get('/admin/backups/logs');
      setLogs(data);
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const handleZipBackup = async () => {
    setExporting(true);
    try {
      const response = await api.get('/admin/backups/export-zip', { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `medinest-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      notify('Complete Firestore database ZIP backup downloaded.', 'success');
      await loadLogs();
    } catch (err) {
      notify(getApiError(err, 'Backup failed.'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleJsonBackup = async () => {
    setExporting(true);
    try {
      const { data } = await api.get('/admin/reports/data');
      exportJsonDownload({ exportedAt: new Date().toISOString(), ...data }, `medinest-json-backup-${new Date().toISOString().slice(0, 10)}.json`);
      notify('JSON backup downloaded.', 'success');
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="card-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-ink">Database Backup & Export Center</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Complete JSON and ZIP database exports are separate from formal PDF reports.
            </p>
          </div>
          <div className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs">
            Firebase Storage: <strong>{hospitalSettings.storageConfigured ? 'Configured' : 'Not Configured (Local Export Active)'}</strong>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" disabled={exporting} onClick={handleZipBackup} className="btn-primary text-xs">
            <Archive className="h-4 w-4" /> {exporting ? 'Exporting...' : 'Download Full ZIP Backup'}
          </button>
          <button type="button" disabled={exporting} onClick={handleJsonBackup} className="btn-secondary text-xs">
            <Database className="h-4 w-4" /> Export JSON Snapshot
          </button>
        </div>
      </div>

      <div className="card-surface p-5">
        <h3 className="text-base font-bold text-ink">Backup History</h3>
        {logs.backupLogs.length === 0 ? (
          <p className="mt-3 text-xs text-ink-muted">No backups triggered yet.</p>
        ) : (
          <div className="mt-3 space-y-2 text-xs">
            {logs.backupLogs.map((b) => (
              <div key={b.backupId} className="flex flex-wrap justify-between border-b border-line pb-2">
                <span><strong>{b.backupId}</strong> ({b.type.toUpperCase()}) - {b.recordCount} records</span>
                <span>{b.status} | {b.timestamp}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminAuditView() {
  const { notify } = useApp();
  const [data, setData] = useState({ auditLogs: [], receptionistActivity: [] });

  useEffect(() => {
    api.get('/admin/audit-logs').then((res) => setData(res.data)).catch((err) => notify(getApiError(err), 'error'));
  }, []);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="card-surface p-5">
        <h2 className="text-base font-bold text-ink">System Audit Logs (Append-Only)</h2>
        <div className="mt-3 max-h-[500px] space-y-2 overflow-y-auto text-xs">
          {data.auditLogs.length === 0 ? (
            <EmptyState title="No audit logs yet" />
          ) : (
            data.auditLogs.map((log) => (
              <div key={log.auditId} className="rounded-lg border border-line bg-canvas p-3">
                <div className="flex justify-between font-bold text-ink">
                  <span>{log.action}</span>
                  <span>{log.userRole}</span>
                </div>
                <p className="text-ink-muted">{log.recordType}: {log.recordId} | {log.timestamp}</p>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="card-surface p-5">
        <h2 className="text-base font-bold text-ink">Receptionist Activity Logs</h2>
        <div className="mt-3 max-h-[500px] space-y-2 overflow-y-auto text-xs">
          {data.receptionistActivity.length === 0 ? (
            <EmptyState title="No receptionist activity recorded yet" />
          ) : (
            data.receptionistActivity.map((act) => (
              <div key={act.activityId} className="rounded-lg border border-line bg-canvas p-3">
                <div className="flex justify-between font-bold text-ink">
                  <span>{act.action}</span>
                  <span>{act.date} {act.time}</span>
                </div>
                <p className="text-ink-muted">Staff: {act.receptionistName} | Patient: {act.patientId || '-'} | {act.result}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function AdminSettingsView() {
  const { hospitalSettings, websiteSettings, refreshPublicCatalog, notify } = useApp();
  const [hosp, setHosp] = useState(hospitalSettings);
  const [web, setWeb] = useState(websiteSettings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setHosp(hospitalSettings);
    setWeb(websiteSettings);
  }, [hospitalSettings, websiteSettings]);

  const saveHospital = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/admin/settings/hospital', hosp);
      await refreshPublicCatalog();
      notify('Hospital & Payment settings saved.', 'success');
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveWebsite = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/admin/settings/website', web);
      await refreshPublicCatalog();
      notify('Website & Maintenance settings updated.', 'success');
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={saveHospital} className="card-surface space-y-3 p-6">
        <h2 className="text-lg font-bold text-ink">Hospital, Contact & Payment Settings</h2>
        <input type="text" placeholder="Hospital Name" className="input-field" value={hosp.hospitalName || ''} onChange={(e) => setHosp({ ...hosp, hospitalName: e.target.value })} />
        <input type="text" placeholder="Address" className="input-field" value={hosp.address || ''} onChange={(e) => setHosp({ ...hosp, address: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <input type="text" placeholder="General Phone" className="input-field" value={hosp.phone || ''} onChange={(e) => setHosp({ ...hosp, phone: e.target.value })} />
          <input type="text" placeholder="Emergency Phone" className="input-field" value={hosp.emergencyPhone || ''} onChange={(e) => setHosp({ ...hosp, emergencyPhone: e.target.value })} />
          <input type="text" placeholder="Ambulance Phone" className="input-field" value={hosp.ambulancePhone || ''} onChange={(e) => setHosp({ ...hosp, ambulancePhone: e.target.value })} />
          <input type="text" placeholder="WhatsApp Number (9198...)" className="input-field" value={hosp.whatsappNumber || ''} onChange={(e) => setHosp({ ...hosp, whatsappNumber: e.target.value })} />
        </div>
        <input type="email" placeholder="Official Email" className="input-field" value={hosp.email || ''} onChange={(e) => setHosp({ ...hosp, email: e.target.value })} />
        <input type="text" placeholder="Opening Hours" className="input-field" value={hosp.openingHours || ''} onChange={(e) => setHosp({ ...hosp, openingHours: e.target.value })} />
        <div className="grid grid-cols-2 gap-3 border-t border-line pt-3">
          <input type="text" placeholder="Hospital UPI ID" className="input-field" value={hosp.upiId || ''} onChange={(e) => setHosp({ ...hosp, upiId: e.target.value })} />
          <input type="text" placeholder="UPI Display Name" className="input-field" value={hosp.upiName || ''} onChange={(e) => setHosp({ ...hosp, upiName: e.target.value })} />
        </div>
        <div className="rounded-lg border border-line bg-canvas p-3 text-xs">
          <p className="font-bold text-ink">Razorpay Gateway (Disabled by Default)</p>
          <p className="text-ink-muted">Configure secret keys in backend/.env before enabling live Razorpay processing.</p>
        </div>
        <button type="submit" disabled={saving} className="btn-primary text-xs">Save Hospital Settings</button>
      </form>

      <form onSubmit={saveWebsite} className="card-surface space-y-3 p-6">
        <h2 className="text-lg font-bold text-ink">Website Content & Maintenance Mode</h2>
        <input type="text" placeholder="Hero Title" className="input-field" value={web.heroTitle || ''} onChange={(e) => setWeb({ ...web, heroTitle: e.target.value })} />
        <textarea rows={2} placeholder="Hero Subtitle" className="input-field" value={web.heroSubtitle || ''} onChange={(e) => setWeb({ ...web, heroSubtitle: e.target.value })} />
        <textarea rows={2} placeholder="About Text" className="input-field" value={web.aboutText || ''} onChange={(e) => setWeb({ ...web, aboutText: e.target.value })} />
        <input type="text" placeholder="Hero Image URL or IMGBB Embed Code" className="input-field" value={web.heroImageInput || ''} onChange={(e) => setWeb({ ...web, heroImageInput: e.target.value })} />

        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-amber-950">
            <input
              type="checkbox"
              checked={Boolean(web.maintenanceMode)}
              onChange={(e) => setWeb({ ...web, maintenanceMode: e.target.checked })}
            />
            <ShieldAlert className="h-4 w-4" />
            Enable Public Maintenance Mode (Admin Panel stays accessible)
          </label>
          <textarea
            rows={2}
            className="input-field mt-2 text-xs"
            placeholder="Maintenance notice shown to public patients"
            value={web.maintenanceMessage || ''}
            onChange={(e) => setWeb({ ...web, maintenanceMessage: e.target.value })}
          />
        </div>
        <button type="submit" disabled={saving} className="btn-primary text-xs">
          <CheckCircle2 className="h-4 w-4" /> Save Website & Maintenance Settings
        </button>
      </form>
    </div>
  );
}
