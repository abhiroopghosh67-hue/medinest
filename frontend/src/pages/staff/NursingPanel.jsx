import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  ClipboardCheck,
  HeartPulse,
  FileText,
  BedDouble,
} from 'lucide-react';
import { DashboardShell } from '../../layouts/DashboardShell.jsx';
import { useApp } from '../../contexts/AppContext.jsx';
import { api, getApiError } from '../../services/api.js';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import { CardGridSkeleton, EmptyState, ErrorState } from '../../components/Skeletons.jsx';

export function NursingPanel() {
  const { notify } = useApp();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [data, setData] = useState({ admissions: [], beds: [], vitals: [], tasks: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [vitalForm, setVitalForm] = useState({
    patientId: '',
    bloodPressure: '120/80',
    heartRate: 76,
    temperatureF: 98.6,
    spo2: 98,
    notes: '',
  });
  const [taskForm, setTaskForm] = useState({ patientId: '', wardInfo: '', instruction: '' });

  const loadNursing = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/nursing/overview');
      setData(res.data);
    } catch (err) {
      setError(getApiError(err, 'Unable to load Nursing dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNursing();
  }, [loadNursing]);

  const recordVitals = async (e) => {
    e.preventDefault();
    try {
      await api.post('/nursing/vitals', vitalForm);
      notify('Patient vitals recorded with staff timestamp.', 'success');
      setVitalForm({ patientId: '', bloodPressure: '120/80', heartRate: 76, temperatureF: 98.6, spo2: 98, notes: '' });
      await loadNursing();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const createTask = async (e) => {
    e.preventDefault();
    try {
      await api.post('/nursing/tasks', taskForm);
      notify('Care task added.', 'success');
      setTaskForm({ patientId: '', wardInfo: '', instruction: '' });
      await loadNursing();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const navItems = [
    { id: 'dashboard', label: 'Nursing Dashboard', icon: LayoutDashboard },
    { id: 'patients', label: 'Assigned Patients', icon: Users },
    { id: 'tasks', label: 'Patient Care Tasks', icon: ClipboardCheck },
    { id: 'vitals', label: 'Vital Records', icon: HeartPulse },
    { id: 'notes', label: 'Nursing Notes', icon: FileText },
    { id: 'wards', label: 'Ward Management', icon: BedDouble },
  ];

  return (
    <DashboardShell
      title={navItems.find((n) => n.id === activeTab)?.label || 'Nursing Staff'}
      roleLabel="Nursing Station"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
    >
      {loading && data.admissions.length === 0 && data.beds.length === 0 ? (
        <CardGridSkeleton count={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadNursing} />
      ) : (
        <>
          {activeTab === 'dashboard' && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Admitted Patients', val: data.admissions.filter((a) => a.status === 'Admitted').length },
                { label: 'Pending Care Tasks', val: data.tasks.filter((t) => t.status !== 'Completed').length },
                { label: 'Vitals Recorded', val: data.vitals.length },
                { label: 'Occupied Beds', val: data.beds.filter((b) => b.status === 'Occupied').length },
              ].map((c) => (
                <div key={c.label} className="card-surface p-4">
                  <p className="text-xs font-semibold text-ink-muted">{c.label}</p>
                  <p className="mt-2 text-2xl font-extrabold text-ink">{c.val}</p>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'patients' && (
            data.admissions.length === 0 ? <EmptyState title="No admitted patients assigned" /> : (
              <div className="space-y-3">
                {data.admissions.map((adm) => (
                  <div key={adm.admissionId} className="card-surface flex flex-wrap justify-between p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{adm.patientName} ({adm.patientId})</p>
                      <p className="text-xs text-ink-muted">Doctor: {adm.doctorName} | Reason: {adm.reason}</p>
                    </div>
                    <StatusBadge status={adm.status} />
                  </div>
                ))}
              </div>
            )
          )}

          {activeTab === 'tasks' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form onSubmit={createTask} className="card-surface space-y-3 p-5">
                <h2 className="text-base font-bold text-ink">Add Patient Care Task</h2>
                <input type="text" placeholder="Patient ID" className="input-field" value={taskForm.patientId} onChange={(e) => setTaskForm({ ...taskForm, patientId: e.target.value })} required />
                <input type="text" placeholder="Ward / Bed" className="input-field" value={taskForm.wardInfo} onChange={(e) => setTaskForm({ ...taskForm, wardInfo: e.target.value })} />
                <textarea rows={3} placeholder="Care Instruction" className="input-field" value={taskForm.instruction} onChange={(e) => setTaskForm({ ...taskForm, instruction: e.target.value })} required />
                <button type="submit" className="btn-primary text-xs">Save Care Task</button>
              </form>

              <div className="space-y-2">
                {data.tasks.map((t) => (
                  <div key={t.taskId} className="card-surface flex items-center justify-between gap-3 p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{t.patientId} ({t.wardInfo || 'Ward'})</p>
                      <p className="text-xs text-ink-muted">{t.instruction}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.patch(`/nursing/tasks/${t.taskId}`, { status: 'Completed' });
                        notify('Task marked completed.', 'success');
                        await loadNursing();
                      }}
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      {t.status}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(activeTab === 'vitals' || activeTab === 'notes') && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form onSubmit={recordVitals} className="card-surface space-y-3 p-5">
                <h2 className="text-base font-bold text-ink">Record Patient Vitals & Nursing Note</h2>
                <input type="text" placeholder="Patient ID (MN-PAT-...)" className="input-field" value={vitalForm.patientId} onChange={(e) => setVitalForm({ ...vitalForm, patientId: e.target.value })} required />
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <input type="text" placeholder="BP (120/80)" className="input-field" value={vitalForm.bloodPressure} onChange={(e) => setVitalForm({ ...vitalForm, bloodPressure: e.target.value })} required />
                  <input type="number" placeholder="Heart Rate (bpm)" className="input-field" value={vitalForm.heartRate} onChange={(e) => setVitalForm({ ...vitalForm, heartRate: e.target.value })} required />
                  <input type="number" step="0.1" placeholder="Temp (F)" className="input-field" value={vitalForm.temperatureF} onChange={(e) => setVitalForm({ ...vitalForm, temperatureF: e.target.value })} required />
                  <input type="number" placeholder="SpO2 (%)" className="input-field" value={vitalForm.spo2} onChange={(e) => setVitalForm({ ...vitalForm, spo2: e.target.value })} required />
                </div>
                <textarea rows={3} placeholder="Nursing Observation / Notes" className="input-field" value={vitalForm.notes} onChange={(e) => setVitalForm({ ...vitalForm, notes: e.target.value })} />
                <button type="submit" className="btn-primary text-xs">Save Vitals</button>
              </form>

              <div className="space-y-2">
                {data.vitals.map((v) => (
                  <div key={v.vitalId} className="card-surface p-4 text-xs">
                    <p className="font-bold text-ink">{v.patientId} | BP {v.bloodPressure} | HR {v.heartRate} | {v.temperatureF}F | SpO2 {v.spo2}%</p>
                    <p className="mt-1 text-ink-muted">{v.notes}</p>
                    <p className="mt-1 text-[11px] text-primary-deep">Recorded by {v.recordedByEmail} at {v.timestamp}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'wards' && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.beds.map((b) => (
                <div key={b.bedId} className="card-surface flex items-center justify-between p-4 text-sm">
                  <div>
                    <p className="font-bold text-ink">{b.wardName}</p>
                    <p className="text-xs text-ink-muted">Bed {b.bedNumber}</p>
                  </div>
                  <StatusBadge status={b.status === 'Available' ? 'Confirmed' : 'Pending'} />
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </DashboardShell>
  );
}
