import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  CalendarCheck,
  CalendarDays,
  Users,
  UserCheck,
  FileHeart,
  FilePlus2,
  FileText,
  History,
  Clock,
  CalendarOff,
  MessageSquare,
  Bell,
  ArrowRightCircle,
  CheckCircle2,
  Download,
  Lock,
  Plus,
  Trash2,
  Search,
  FlaskConical,
  Video,
  FileCheck2,
} from 'lucide-react';
import { DashboardShell } from '../../layouts/DashboardShell.jsx';
import { useApp } from '../../contexts/AppContext.jsx';
import { api, getApiError } from '../../services/api.js';
import { downloadPrescriptionPdf, downloadDischargeSummaryPdf } from '../../services/pdfService.js';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import { CardGridSkeleton, EmptyState, ErrorState } from '../../components/Skeletons.jsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';

export function DoctorPanel() {
  const { hospitalSettings, labServices, notify } = useApp();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [dash, setDash] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [labBookings, setLabBookings] = useState([]);
  const [labReports, setLabReports] = useState([]);
  const [teleconsultations, setTeleconsultations] = useState([]);
  const [discharges, setDischarges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [labReqForm, setLabReqForm] = useState({ patientId: '', testId: '', scheduledDate: new Date().toISOString().slice(0, 10), notes: '' });
  const [dischargeForm, setDischargeForm] = useState({
    admissionId: '',
    finalDiagnosis: '',
    treatmentSummary: '',
    medicationInstructions: '',
    followUpRecommendations: '',
    finalBillAmount: 0,
  });

  // Assigned patient lookup
  const [patientSearchId, setPatientSearchId] = useState('');
  const [selectedPatientBundle, setSelectedPatientBundle] = useState(null);

  // Prescription creation / 5-min editing
  const [rxAppointmentId, setRxAppointmentId] = useState('');
  const [rxPatientId, setRxPatientId] = useState('');
  const [editingRxId, setEditingRxId] = useState(null);
  const [rxForm, setRxForm] = useState({
    diagnosis: '',
    symptoms: '',
    clinicalNotes: '',
    advice: '',
    followUpDate: '',
    medicines: [{ name: '', dosage: '', frequency: '', duration: '', instructions: '' }],
  });
  const [savingRx, setSavingRx] = useState(false);

  // Leave & Message forms
  const [leaveForm, setLeaveForm] = useState({ subject: '', leaveDate: '', startTime: '10:00', endTime: '13:00', reason: '' });
  const [msgForm, setMsgForm] = useState({ category: 'General Request', subject: '', description: '' });
  const [confirmNextOpen, setConfirmNextOpen] = useState(false);
  const [tick, setTick] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  const loadDoctorData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dRes, aRes, rxRes, lbRes, lrRes, telRes, dscRes] = await Promise.all([
        api.get('/doctor/dashboard'),
        api.get('/doctor/appointments'),
        api.get('/doctor/prescriptions'),
        api.get('/lab/bookings').catch(() => ({ data: { bookings: [] } })),
        api.get('/lab/reports').catch(() => ({ data: { reports: [] } })),
        api.get('/teleconsultations').catch(() => ({ data: { teleconsultations: [] } })),
        api.get('/discharges').catch(() => ({ data: { discharges: [] } })),
      ]);
      setDash(dRes.data);
      setAppointments(aRes.data.appointments || []);
      setPrescriptions(rxRes.data.prescriptions || []);
      setLabBookings(lbRes.data.bookings || []);
      setLabReports(lrRes.data.reports || []);
      setTeleconsultations(telRes.data.teleconsultations || []);
      setDischarges(dscRes.data.discharges || []);
    } catch (err) {
      setError(getApiError(err, 'Unable to load Doctor dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDoctorData();
  }, [loadDoctorData]);

  const loadAuthorizedPatient = async (pid) => {
    if (!pid?.trim()) return;
    try {
      const { data } = await api.get(`/doctor/patient/${pid.trim()}`);
      setSelectedPatientBundle(data);
      notify(`Loaded authorized records for ${data.patient?.fullName || pid}.`, 'success');
    } catch (err) {
      setSelectedPatientBundle(null);
      notify(getApiError(err, 'Patient not assigned to you.'), 'error');
    }
  };

  const handleNextPatient = async () => {
    setConfirmNextOpen(false);
    try {
      const { data } = await api.post('/doctor/next-patient', {
        currentAppointmentId: dash?.currentPatient?.appointmentId || null,
      });
      notify(data.message, 'success');
      if (data.nextAppointment) {
        setRxAppointmentId(data.nextAppointment.appointmentId);
        setRxPatientId(data.nextAppointment.patientId);
        await loadAuthorizedPatient(data.nextAppointment.patientId);
      }
      await loadDoctorData();
    } catch (err) {
      notify(getApiError(err, 'Could not advance queue.'), 'error');
    }
  };

  const handleCompleteAppointment = async (appointmentId) => {
    try {
      await api.post(`/doctor/appointments/${appointmentId}/complete`);
      notify('Appointment completed and prescription locked.', 'success');
      await loadDoctorData();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleSavePrescription = async (e) => {
    e.preventDefault();
    if (!rxAppointmentId || !rxPatientId) {
      notify('Select an assigned, 100%-paid appointment first.', 'error');
      return;
    }
    setSavingRx(true);
    try {
      if (editingRxId) {
        await api.put(`/doctor/prescriptions/${editingRxId}`, rxForm);
        notify('Prescription updated within 5-minute edit window.', 'success');
      } else {
        await api.post('/doctor/prescriptions', {
          appointmentId: rxAppointmentId,
          patientId: rxPatientId,
          ...rxForm,
        });
        notify('Prescription created! Editable for 5 minutes until Next Patient or Completion.', 'success');
      }
      setEditingRxId(null);
      setRxForm({
        diagnosis: '',
        symptoms: '',
        clinicalNotes: '',
        advice: '',
        followUpDate: '',
        medicines: [{ name: '', dosage: '', frequency: '', duration: '', instructions: '' }],
      });
      await loadDoctorData();
      setActiveTab('prescriptions');
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSavingRx(false);
    }
  };

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'today', label: "Today's Appointments", icon: CalendarCheck },
    { id: 'appointments', label: 'My Appointments', icon: CalendarDays },
    { id: 'patients', label: 'Patient List', icon: Users },
    { id: 'patient-details', label: 'Patient Details', icon: UserCheck },
    { id: 'history', label: 'Medical History', icon: FileHeart },
    { id: 'create-rx', label: 'Create Prescription', icon: FilePlus2 },
    { id: 'prescriptions', label: 'Prescription History', icon: FileText },
    { id: 'lab-requests', label: 'Lab Requests & Reports', icon: FlaskConical },
    { id: 'teleconsult', label: 'Teleconsultation', icon: Video },
    { id: 'discharge', label: 'Discharge Approval', icon: FileCheck2 },
    { id: 'consultations', label: 'Consultation History', icon: History },
    { id: 'schedule', label: 'Schedule Information', icon: Clock },
    { id: 'leave', label: 'Leave Request', icon: CalendarOff },
    { id: 'messages', label: 'Messages to Admin', icon: MessageSquare },
    { id: 'notifications', label: 'Notifications', icon: Bell },
  ];

  const todayApts = dash?.todayAppointments || [];
  const uniqueAssignedPatients = Array.from(
    new Map(appointments.map((a) => [a.patientId, { patientId: a.patientId, patientName: a.patientSnapshot?.fullName || a.patientName }])).values()
  );

  return (
    <DashboardShell
      title={navItems.find((n) => n.id === activeTab)?.label || 'Doctor Panel'}
      roleLabel={`Doctor (${dash?.doctor?.name || 'Clinician'})`}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
    >
      {loading && !dash ? (
        <CardGridSkeleton count={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadDoctorData} />
      ) : (
        <>
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  { label: "Today's Appointments", val: dash.stats.todayAppointments },
                  { label: 'Total Appointments', val: dash.stats.totalAppointments },
                  { label: 'Completed', val: dash.stats.completedAppointments },
                  { label: 'Pending', val: dash.stats.pendingAppointments },
                  { label: 'Eligible Waiting (100% Paid)', val: dash.stats.patientsWaiting },
                ].map((c) => (
                  <div key={c.label} className="card-surface p-4">
                    <p className="text-xs font-semibold text-ink-muted">{c.label}</p>
                    <p className="mt-2 text-2xl font-extrabold text-ink">{c.val}</p>
                  </div>
                ))}
              </div>

              <div className="card-surface flex flex-wrap items-center justify-between gap-4 p-5">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-primary">Active Consultation Queue</p>
                  {dash.currentPatient ? (
                    <div className="mt-1">
                      <p className="text-lg font-extrabold text-ink">
                        Current: {dash.currentPatient.patientSnapshot?.fullName || dash.currentPatient.patientName} ({dash.currentPatient.patientId})
                      </p>
                      <p className="text-xs text-ink-muted">
                        Token #{dash.currentPatient.tokenNumber || '-'} | Slot: {dash.currentPatient.slotLabel}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1 text-sm text-ink-muted">No patient currently in consultation. Click Next Patient to call the next 100%-paid patient.</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {dash.currentPatient ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setRxAppointmentId(dash.currentPatient.appointmentId);
                          setRxPatientId(dash.currentPatient.patientId);
                          setActiveTab('create-rx');
                        }}
                        className="btn-secondary text-xs"
                      >
                        <FilePlus2 className="h-4 w-4" /> Create Prescription
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCompleteAppointment(dash.currentPatient.appointmentId)}
                        className="btn-secondary text-xs"
                      >
                        <CheckCircle2 className="h-4 w-4" /> Complete Appointment
                      </button>
                    </>
                  ) : null}
                  <button type="button" onClick={() => setConfirmNextOpen(true)} className="btn-primary text-xs">
                    <ArrowRightCircle className="h-4 w-4" /> Next Patient
                  </button>
                </div>
              </div>

              <div className="card-surface p-5">
                <h2 className="text-base font-bold text-ink">Upcoming Waiting Queue (100% Payment Verified Only)</h2>
                {dash.upcomingPatients.length === 0 ? (
                  <p className="mt-3 text-sm text-ink-muted">No eligible 100%-paid patients waiting right now.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {dash.upcomingPatients.map((apt) => (
                      <div key={apt.appointmentId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas p-3 text-xs">
                        <div>
                          <span className="font-bold text-ink">Token #{apt.tokenNumber || '-'} - {apt.patientName}</span>
                          <span className="ml-2 text-ink-muted">({apt.patientId}) | {apt.slotLabel}</span>
                        </div>
                        <StatusBadge status={apt.paymentStatus} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {(activeTab === 'today' || activeTab === 'appointments' || activeTab === 'consultations') && (
            <div className="space-y-3">
              {(activeTab === 'today'
                ? todayApts
                : activeTab === 'consultations'
                  ? appointments.filter((a) => a.status === 'Completed')
                  : appointments
              ).map((apt) => (
                <div key={apt.appointmentId} className="card-surface flex flex-wrap items-center justify-between gap-4 p-4 text-sm">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-ink">{apt.appointmentId}</span>
                      <StatusBadge status={apt.status} />
                      <StatusBadge status={apt.paymentStatus} />
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      Patient: <strong>{apt.patientSnapshot?.fullName || apt.patientName}</strong> ({apt.patientId}) | {apt.date} | {apt.slotLabel}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPatientSearchId(apt.patientId);
                        loadAuthorizedPatient(apt.patientId);
                        setActiveTab('patient-details');
                      }}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      View History
                    </button>
                    {apt.fullPaymentVerified && !['Completed', 'Cancelled'].includes(apt.status) ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setRxAppointmentId(apt.appointmentId);
                            setRxPatientId(apt.patientId);
                            setActiveTab('create-rx');
                          }}
                          className="btn-primary px-3 py-1.5 text-xs"
                        >
                          Prescribe
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCompleteAppointment(apt.appointmentId)}
                          className="btn-secondary px-3 py-1.5 text-xs"
                        >
                          Complete
                        </button>
                      </>
                    ) : !apt.fullPaymentVerified ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                        <Lock className="h-3.5 w-3.5" /> Awaiting 100% Payment
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
              {appointments.length === 0 ? <EmptyState title="No appointments assigned" /> : null}
            </div>
          )}

          {activeTab === 'patients' && (
            <div className="space-y-3">
              <h2 className="text-lg font-bold text-ink">Assigned Patients Only</h2>
              {uniqueAssignedPatients.length === 0 ? (
                <EmptyState title="No assigned patients yet" />
              ) : (
                uniqueAssignedPatients.map((p) => (
                  <div key={p.patientId} className="card-surface flex items-center justify-between p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{p.patientName}</p>
                      <p className="text-xs text-ink-muted">{p.patientId}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPatientSearchId(p.patientId);
                        loadAuthorizedPatient(p.patientId);
                        setActiveTab('patient-details');
                      }}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      Open Authorized Records
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {(activeTab === 'patient-details' || activeTab === 'history') && (
            <div className="space-y-6">
              <div className="card-surface flex flex-wrap items-center gap-3 p-4">
                <input
                  type="text"
                  placeholder="Enter Assigned Patient ID (e.g., MN-PAT-...)"
                  className="input-field max-w-sm"
                  value={patientSearchId}
                  onChange={(e) => setPatientSearchId(e.target.value)}
                />
                <button type="button" onClick={() => loadAuthorizedPatient(patientSearchId)} className="btn-primary text-xs">
                  <Search className="h-4 w-4" /> Verify & Load Patient
                </button>
              </div>

              {selectedPatientBundle ? (
                <div className="space-y-4">
                  <div className="card-surface p-5">
                    <h3 className="text-lg font-bold text-ink">{selectedPatientBundle.patient?.fullName} ({selectedPatientBundle.patient?.patientId})</h3>
                    <p className="text-xs text-ink-muted">
                      Age: {selectedPatientBundle.patient?.age} | Gender: {selectedPatientBundle.patient?.gender} | Blood Group: {selectedPatientBundle.patient?.bloodGroup || '-'}
                    </p>
                    <p className="mt-1 text-xs text-danger">
                      Allergies: {(selectedPatientBundle.patient?.allergies || []).join(', ') || 'None recorded'}
                    </p>
                  </div>

                  <div className="card-surface p-5">
                    <h4 className="text-base font-bold text-ink">Medical & Consultation Records</h4>
                    {selectedPatientBundle.medicalRecords.length === 0 ? (
                      <p className="mt-2 text-xs text-ink-muted">No previous clinical records.</p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {selectedPatientBundle.medicalRecords.map((r) => (
                          <div key={r.recordId} className="rounded-lg border border-line bg-canvas p-3 text-xs">
                            <p className="font-bold text-ink">{r.diagnosis} ({r.createdAt?.slice(0, 10)})</p>
                            <p className="mt-1 text-ink-muted">{r.clinicalNotes}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <EmptyState title="Enter an assigned Patient ID" description="Only patients with an appointment assigned to you can be accessed." />
              )}
            </div>
          )}

          {activeTab === 'create-rx' && (
            <form onSubmit={handleSavePrescription} className="card-surface max-w-4xl space-y-5 p-6">
              <div className="border-b border-line pb-3">
                <h2 className="text-lg font-bold text-ink">
                  {editingRxId ? `Edit Prescription ${editingRxId} (5-Min Window)` : 'Create Digital Prescription'}
                </h2>
                <p className="text-xs text-ink-muted">
                  No digital signature is injected; download/print the PDF for manual pen signature.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink">Select Eligible 100%-Paid Appointment</label>
                  <select
                    className="input-field"
                    value={rxAppointmentId}
                    disabled={Boolean(editingRxId)}
                    onChange={(e) => {
                      const apt = appointments.find((a) => a.appointmentId === e.target.value);
                      setRxAppointmentId(e.target.value);
                      setRxPatientId(apt?.patientId || '');
                    }}
                    required
                  >
                    <option value="">Choose Appointment</option>
                    {appointments
                      .filter((a) => a.fullPaymentVerified && a.status !== 'Cancelled')
                      .map((a) => (
                        <option key={a.appointmentId} value={a.appointmentId}>
                          {a.appointmentId} - {a.patientSnapshot?.fullName || a.patientName} ({a.date})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink">Patient ID</label>
                  <input type="text" className="input-field bg-canvas" value={rxPatientId} readOnly required />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink">Diagnosis</label>
                  <input type="text" className="input-field" value={rxForm.diagnosis} onChange={(e) => setRxForm({ ...rxForm, diagnosis: e.target.value })} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-ink">Follow-up Date</label>
                  <input type="date" className="input-field" value={rxForm.followUpDate} onChange={(e) => setRxForm({ ...rxForm, followUpDate: e.target.value })} />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">Symptoms & Clinical Notes</label>
                <textarea rows={2} className="input-field" value={rxForm.symptoms} onChange={(e) => setRxForm({ ...rxForm, symptoms: e.target.value })} />
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-ink">Medicines</label>
                  <button
                    type="button"
                    onClick={() =>
                      setRxForm({
                        ...rxForm,
                        medicines: [...rxForm.medicines, { name: '', dosage: '', frequency: '', duration: '', instructions: '' }],
                      })
                    }
                    className="btn-secondary px-2.5 py-1 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Medicine
                  </button>
                </div>
                {rxForm.medicines.map((med, idx) => (
                  <div key={idx} className="grid gap-2 rounded-lg border border-line bg-canvas p-3 sm:grid-cols-5">
                    <input
                      type="text"
                      placeholder="Medicine Name"
                      className="input-field text-xs"
                      value={med.name}
                      onChange={(e) => {
                        const next = [...rxForm.medicines];
                        next[idx].name = e.target.value;
                        setRxForm({ ...rxForm, medicines: next });
                      }}
                      required
                    />
                    <input
                      type="text"
                      placeholder="Dosage (500mg)"
                      className="input-field text-xs"
                      value={med.dosage}
                      onChange={(e) => {
                        const next = [...rxForm.medicines];
                        next[idx].dosage = e.target.value;
                        setRxForm({ ...rxForm, medicines: next });
                      }}
                      required
                    />
                    <input
                      type="text"
                      placeholder="Frequency (1-0-1)"
                      className="input-field text-xs"
                      value={med.frequency}
                      onChange={(e) => {
                        const next = [...rxForm.medicines];
                        next[idx].frequency = e.target.value;
                        setRxForm({ ...rxForm, medicines: next });
                      }}
                      required
                    />
                    <input
                      type="text"
                      placeholder="Duration (5 days)"
                      className="input-field text-xs"
                      value={med.duration}
                      onChange={(e) => {
                        const next = [...rxForm.medicines];
                        next[idx].duration = e.target.value;
                        setRxForm({ ...rxForm, medicines: next });
                      }}
                      required
                    />
                    <div className="flex gap-1">
                      <input
                        type="text"
                        placeholder="After food"
                        className="input-field text-xs"
                        value={med.instructions}
                        onChange={(e) => {
                          const next = [...rxForm.medicines];
                          next[idx].instructions = e.target.value;
                          setRxForm({ ...rxForm, medicines: next });
                        }}
                      />
                      {rxForm.medicines.length > 1 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setRxForm({ ...rxForm, medicines: rxForm.medicines.filter((_, i) => i !== idx) })
                          }
                          className="rounded-lg border border-line bg-white px-2 text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">General Advice</label>
                <textarea rows={2} className="input-field" value={rxForm.advice} onChange={(e) => setRxForm({ ...rxForm, advice: e.target.value })} />
              </div>

              <button type="submit" disabled={savingRx} className="btn-primary">
                {savingRx ? 'Saving...' : editingRxId ? 'Update Prescription' : 'Save Prescription (5-Min Edit Window)'}
              </button>
            </form>
          )}

          {activeTab === 'prescriptions' && (
            <div className="space-y-4">
              {prescriptions.length === 0 ? (
                <EmptyState title="No prescriptions created yet" />
              ) : (
                prescriptions.map((rx) => {
                  const remainingSec = rx.editableUntilMs ? Math.max(0, Math.floor((rx.editableUntilMs - tick) / 1000)) : 0;
                  const canEdit = !rx.isLocked && remainingSec > 0;
                  return (
                    <div key={rx.prescriptionId} className="card-surface p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-base font-bold text-ink">{rx.prescriptionId} - {rx.patientName}</span>
                            <StatusBadge status={canEdit ? 'Draft' : 'Finalized'} />
                          </div>
                          <p className="text-xs text-ink-muted">
                            Diagnosis: {rx.diagnosis} | Appointment: {rx.appointmentId}
                            {canEdit ? ` | Editable for ${Math.floor(remainingSec / 60)}m ${remainingSec % 60}s` : ' | Locked & Finalized'}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {canEdit ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRxId(rx.prescriptionId);
                                setRxAppointmentId(rx.appointmentId);
                                setRxPatientId(rx.patientId);
                                setRxForm({
                                  diagnosis: rx.diagnosis,
                                  symptoms: rx.symptoms || '',
                                  clinicalNotes: rx.clinicalNotes || '',
                                  advice: rx.advice || '',
                                  followUpDate: rx.followUpDate || '',
                                  medicines: rx.medicines || [],
                                });
                                setActiveTab('create-rx');
                              }}
                              className="btn-secondary px-3 py-1.5 text-xs"
                            >
                              Edit ({Math.ceil(remainingSec / 60)}m left)
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={async () => {
                              downloadPrescriptionPdf(rx, hospitalSettings);
                              await api.post(`/doctor/prescriptions/${rx.prescriptionId}/pdf-generated`);
                            }}
                            className="btn-primary px-3 py-1.5 text-xs"
                          >
                            <Download className="h-3.5 w-3.5" /> Print / PDF
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'schedule' && (
            <div className="card-surface max-w-2xl space-y-3 p-6 text-sm">
              <h2 className="text-lg font-bold text-ink">Official Admin-Configured Schedule</h2>
              <p>Consultation Duration: <strong>{dash.doctor?.consultationDurationMinutes} minutes/patient</strong> ({dash.doctor?.patientsPerHour} patients/hour)</p>
              <p>Working Days: <strong>{(dash.doctor?.availableDays || []).join(', ')}</strong></p>
              <div className="space-y-1">
                <p className="font-semibold">Sessions:</p>
                {(dash.doctor?.sessions || []).map((s, i) => (
                  <p key={i} className="text-xs text-ink-muted">{s.label}: {s.start} - {s.end}</p>
                ))}
              </div>
              <p className="rounded-lg bg-canvas p-3 text-xs text-ink-muted">
                Schedule changes require Admin approval. Use Leave Request to request time off.
              </p>
            </div>
          )}

          {activeTab === 'leave' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/doctor/leaves', leaveForm);
                    notify('Leave request sent to Admin for approval.', 'success');
                    setLeaveForm({ subject: '', leaveDate: '', startTime: '10:00', endTime: '13:00', reason: '' });
                    await loadDoctorData();
                  } catch (err) {
                    notify(getApiError(err), 'error');
                  }
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-base font-bold text-ink">Submit Leave Request to Admin</h2>
                <input type="text" placeholder="Subject" className="input-field" value={leaveForm.subject} onChange={(e) => setLeaveForm({ ...leaveForm, subject: e.target.value })} required />
                <input type="date" className="input-field" value={leaveForm.leaveDate} onChange={(e) => setLeaveForm({ ...leaveForm, leaveDate: e.target.value })} required />
                <div className="grid grid-cols-2 gap-3">
                  <input type="time" className="input-field" value={leaveForm.startTime} onChange={(e) => setLeaveForm({ ...leaveForm, startTime: e.target.value })} required />
                  <input type="time" className="input-field" value={leaveForm.endTime} onChange={(e) => setLeaveForm({ ...leaveForm, endTime: e.target.value })} required />
                </div>
                <textarea rows={3} placeholder="Reason" className="input-field" value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} required />
                <button type="submit" className="btn-primary text-xs">Send Leave Request</button>
              </form>

              <div className="space-y-3">
                {dash.leaveRequests.length === 0 ? (
                  <EmptyState title="No leave requests submitted" />
                ) : (
                  dash.leaveRequests.map((lv) => (
                    <div key={lv.leaveId} className="card-surface p-4 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-ink">{lv.subject}</span>
                        <StatusBadge status={lv.status} />
                      </div>
                      <p className="text-xs text-ink-muted">{lv.leaveDate} ({lv.startTime} - {lv.endTime})</p>
                      <p className="mt-1 text-xs">{lv.reason}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'messages' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/doctor/messages', msgForm);
                    notify('Message sent to Admin.', 'success');
                    setMsgForm({ category: 'General Request', subject: '', description: '' });
                    await loadDoctorData();
                  } catch (err) {
                    notify(getApiError(err), 'error');
                  }
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-base font-bold text-ink">Message Hospital Admin</h2>
                <select className="input-field" value={msgForm.category} onChange={(e) => setMsgForm({ ...msgForm, category: e.target.value })}>
                  <option value="Leave Request">Leave Request</option>
                  <option value="Schedule Request">Schedule Request</option>
                  <option value="General Request">General Request</option>
                  <option value="Other Issue">Other Issue</option>
                </select>
                <input type="text" placeholder="Subject" className="input-field" value={msgForm.subject} onChange={(e) => setMsgForm({ ...msgForm, subject: e.target.value })} required />
                <textarea rows={3} placeholder="Description" className="input-field" value={msgForm.description} onChange={(e) => setMsgForm({ ...msgForm, description: e.target.value })} required />
                <button type="submit" className="btn-primary text-xs">Send Message</button>
              </form>

              <div className="space-y-3">
                {dash.messages.map((m) => (
                  <div key={m.messageId} className="card-surface p-4 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-ink">{m.subject}</span>
                      <StatusBadge status={m.status} />
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">{m.description}</p>
                    {m.reply ? <p className="mt-2 rounded bg-mint/50 p-2 text-xs text-primary-deep">Admin Reply: {m.reply}</p> : null}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'lab-requests' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/lab/bookings', labReqForm);
                    notify('Diagnostic test request sent to Laboratory.', 'success');
                    setLabReqForm({ patientId: '', testId: '', scheduledDate: new Date().toISOString().slice(0, 10), notes: '' });
                    await loadDoctorData();
                  } catch (err) {
                    notify(getApiError(err), 'error');
                  }
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-base font-bold text-ink">Request Diagnostic Lab Test</h2>
                <input type="text" placeholder="Assigned Patient ID (MN-PAT-...)" className="input-field" value={labReqForm.patientId} onChange={(e) => setLabReqForm({ ...labReqForm, patientId: e.target.value })} required />
                <select className="input-field" value={labReqForm.testId} onChange={(e) => setLabReqForm({ ...labReqForm, testId: e.target.value })} required>
                  <option value="">Select Diagnostic Test</option>
                  {labServices.map((l) => (
                    <option key={l.labServiceId} value={l.labServiceId}>{l.name} ({l.category})</option>
                  ))}
                </select>
                <input type="date" className="input-field" value={labReqForm.scheduledDate} onChange={(e) => setLabReqForm({ ...labReqForm, scheduledDate: e.target.value })} required />
                <input type="text" placeholder="Clinical Notes for Lab" className="input-field" value={labReqForm.notes} onChange={(e) => setLabReqForm({ ...labReqForm, notes: e.target.value })} />
                <button type="submit" className="btn-primary text-xs">Send Lab Request</button>
              </form>

              <div className="space-y-3">
                <h3 className="text-base font-bold text-ink">Lab Bookings & Reports ({labReports.length})</h3>
                {labBookings.map((b) => (
                  <div key={b.labBookingId} className="card-surface flex justify-between p-4 text-xs">
                    <span><strong>{b.testName}</strong> - {b.patientName} ({b.patientId})</span>
                    <StatusBadge status={b.status} />
                  </div>
                ))}
                {labReports.map((r) => (
                  <div key={r.labReportId} className="card-surface p-4 text-xs">
                    <p className="font-bold text-ink">{r.labReportId} - {r.testName} ({r.patientName})</p>
                    <p className="text-ink-muted">{r.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'teleconsult' && (
            <div className="space-y-3">
              <h2 className="text-lg font-bold text-ink">Assigned Teleconsultations</h2>
              {teleconsultations.length === 0 ? (
                <EmptyState title="No teleconsultations assigned" />
              ) : (
                teleconsultations.map((tc) => (
                  <div key={tc.teleId} className="card-surface p-4 text-sm">
                    <div className="flex justify-between">
                      <span className="font-bold text-ink">{tc.patientName} ({tc.patientId})</span>
                      <StatusBadge status={tc.status} />
                    </div>
                    <p className="text-xs text-ink-muted">{tc.scheduledDate} at {tc.scheduledTime} | {tc.topic}</p>
                    <p className="mt-2 rounded bg-mint/50 p-2 font-mono text-xs text-primary-deep">Private Session Room: {tc.sessionRoomCode}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'discharge' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/discharges', dischargeForm);
                    notify('Discharge summary approved and admission closed.', 'success');
                    setDischargeForm({ admissionId: '', finalDiagnosis: '', treatmentSummary: '', medicationInstructions: '', followUpRecommendations: '', finalBillAmount: 0 });
                    await loadDoctorData();
                  } catch (err) {
                    notify(getApiError(err), 'error');
                  }
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-base font-bold text-ink">Approve Discharge Summary</h2>
                <input type="text" placeholder="Admission ID (MN-ADM-...)" className="input-field" value={dischargeForm.admissionId} onChange={(e) => setDischargeForm({ ...dischargeForm, admissionId: e.target.value })} required />
                <input type="text" placeholder="Final Diagnosis" className="input-field" value={dischargeForm.finalDiagnosis} onChange={(e) => setDischargeForm({ ...dischargeForm, finalDiagnosis: e.target.value })} required />
                <textarea rows={3} placeholder="Treatment Summary" className="input-field" value={dischargeForm.treatmentSummary} onChange={(e) => setDischargeForm({ ...dischargeForm, treatmentSummary: e.target.value })} required />
                <textarea rows={2} placeholder="Medication Instructions" className="input-field" value={dischargeForm.medicationInstructions} onChange={(e) => setDischargeForm({ ...dischargeForm, medicationInstructions: e.target.value })} />
                <input type="text" placeholder="Follow-up Recommendations" className="input-field" value={dischargeForm.followUpRecommendations} onChange={(e) => setDischargeForm({ ...dischargeForm, followUpRecommendations: e.target.value })} />
                <button type="submit" className="btn-primary text-xs">Approve & Generate Discharge Summary</button>
              </form>

              <div className="space-y-3">
                {discharges.map((dsc) => (
                  <div key={dsc.dischargeId} className="card-surface flex items-center justify-between p-4 text-xs">
                    <div>
                      <p className="font-bold text-ink">{dsc.dischargeId} - {dsc.patientName}</p>
                      <p className="text-ink-muted">{dsc.finalDiagnosis}</p>
                    </div>
                    <button type="button" onClick={() => downloadDischargeSummaryPdf(dsc, hospitalSettings)} className="btn-secondary px-2.5 py-1 text-xs">
                      <Download className="h-3.5 w-3.5" /> PDF
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'notifications' && (
            <EmptyState title="Notifications synced" description="Queue and leave approvals update automatically in your dashboard." />
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmNextOpen}
        title="Advance to Next Patient"
        message="This will automatically complete the current consultation, lock the previous prescription against further edits, and call the next 100%-paid waiting patient."
        confirmLabel="Call Next Patient"
        onConfirm={handleNextPatient}
        onCancel={() => setConfirmNextOpen(false)}
      />
    </DashboardShell>
  );
}
