import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  LayoutDashboard,
  User,
  CalendarPlus,
  CalendarDays,
  ListOrdered,
  FileHeart,
  FileText,
  Pill,
  FlaskConical,
  CreditCard,
  QrCode,
  Users,
  Siren,
  Bell,
  MessageSquareWarning,
  Settings,
  Download,
  Printer,
  RefreshCw,
  Lock,
  Video,
  FileCheck2,
  Bot,
} from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { io } from 'socket.io-client';
import { DashboardShell } from '../../layouts/DashboardShell.jsx';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useApp } from '../../contexts/AppContext.jsx';
import { api, getApiError } from '../../services/api.js';
import {
  downloadInvoicePdf,
  downloadPrescriptionPdf,
  downloadDischargeSummaryPdf,
} from '../../services/pdfService.js';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import { CardGridSkeleton, EmptyState, ErrorState } from '../../components/Skeletons.jsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { AiHealthAssistant } from '../../components/AiHealthAssistant.jsx';
import { PatientBookingFlow } from './PatientBookingFlow.jsx';

export function PatientPanel() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { firebaseUser, userRecord } = useAuth();
  const { hospitalSettings, labServices, doctors, language, setLanguage, largeText, setLargeText, highContrast, setHighContrast, t, notify } = useApp();

  const initialTab = searchParams.get('tab') || 'dashboard';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [dashData, setDashData] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [queueItems, setQueueItems] = useState([]);
  const [historyData, setHistoryData] = useState({ medicalRecords: [], prescriptions: [], labReports: [] });
  const [billingData, setBillingData] = useState({ invoices: [], payments: [], refunds: [] });
  const [notifications, setNotifications] = useState([]);
  const [familyMembers, setFamilyMembers] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [labBookings, setLabBookings] = useState([]);
  const [teleconsultations, setTeleconsultations] = useState([]);
  const [discharges, setDischarges] = useState([]);

  const [labBookForm, setLabBookForm] = useState({
    testId: '',
    scheduledDate: new Date().toISOString().slice(0, 10),
    homeSampleCollection: false,
    collectionAddress: '',
    notes: '',
  });
  const [teleForm, setTeleForm] = useState({
    doctorId: '',
    scheduledDate: new Date().toISOString().slice(0, 10),
    scheduledTime: '11:00',
    topic: '',
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Action states
  const [profileForm, setProfileForm] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [payModalApt, setPayModalApt] = useState(null);
  const [payUtr, setPayUtr] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  const [familyForm, setFamilyForm] = useState({ name: '', relationship: '', dob: '', gender: 'Male', mobile: '', consentGranted: false });
  const [reminderForm, setReminderForm] = useState({ medicineName: '', dosage: '', timeLabel: '', notes: '' });
  const [complaintForm, setComplaintForm] = useState({ category: 'General Service Issue', description: '' });

  const qrCanvasRef = useRef(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dRes, aRes, qRes, hRes, bRes, nRes, fRes, rRes, cRes, lbRes, telRes, dscRes] = await Promise.all([
        api.get('/patient/dashboard'),
        api.get('/patient/appointments'),
        api.get('/patient/queue'),
        api.get('/patient/medical-history'),
        api.get('/patient/invoices'),
        api.get('/patient/notifications'),
        api.get('/patient/family'),
        api.get('/patient/reminders'),
        api.get('/patient/complaints'),
        api.get('/lab/bookings').catch(() => ({ data: { bookings: [] } })),
        api.get('/teleconsultations').catch(() => ({ data: { teleconsultations: [] } })),
        api.get('/discharges').catch(() => ({ data: { discharges: [] } })),
      ]);
      setDashData(dRes.data);
      setProfileForm(dRes.data.patient || {});
      setAppointments(aRes.data.appointments || []);
      setQueueItems(qRes.data.queueItems || []);
      setHistoryData(hRes.data);
      setBillingData(bRes.data);
      setNotifications(nRes.data.notifications || []);
      setFamilyMembers(fRes.data.familyMembers || []);
      setReminders(rRes.data.reminders || []);
      setComplaints(cRes.data.complaints || []);
      setLabBookings(lbRes.data.bookings || []);
      setTeleconsultations(telRes.data.teleconsultations || []);
      setDischarges(dscRes.data.discharges || []);
    } catch (err) {
      setError(getApiError(err, 'Unable to load patient dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Real-time Socket.IO queue & appointment updates
  useEffect(() => {
    const socketUrl = import.meta.env.VITE_SOCKET_URL;
    if (!socketUrl || !firebaseUser) return () => {};
    let socket;
    firebaseUser.getIdToken().then((token) => {
      socket = io(socketUrl, { auth: { token } });
      socket.on('appointment:updated', () => loadAll());
      socket.on('queue:updated', () => loadAll());
    });
    return () => {
      if (socket) socket.disconnect();
    };
  }, [firebaseUser, loadAll]);

  const switchTab = (id) => {
    setActiveTab(id);
    setSearchParams({ tab: id });
  };

  const navItems = [
    { id: 'dashboard', label: t('patient.dashboard'), icon: LayoutDashboard },
    { id: 'profile', label: t('patient.profile'), icon: User },
    { id: 'book', label: t('patient.bookAppointment'), icon: CalendarPlus },
    { id: 'appointments', label: t('patient.appointments'), icon: CalendarDays },
    { id: 'queue', label: t('patient.queue'), icon: ListOrdered },
    { id: 'records', label: t('patient.medicalRecords'), icon: FileHeart },
    { id: 'prescriptions', label: t('patient.prescriptions'), icon: FileText },
    { id: 'reminders', label: t('patient.reminders'), icon: Pill },
    { id: 'lab', label: t('patient.labReports'), icon: FlaskConical },
    { id: 'teleconsult', label: 'Teleconsultation', icon: Video },
    { id: 'discharges', label: 'Discharge Summaries', icon: FileCheck2 },
    { id: 'billing', label: t('patient.billing'), icon: CreditCard },
    { id: 'qr', label: t('patient.qrCard'), icon: QrCode },
    { id: 'family', label: t('patient.family'), icon: Users },
    { id: 'assistant', label: 'AI Health Assistant', icon: Bot },
    { id: 'emergency', label: t('patient.emergency'), icon: Siren },
    { id: 'notifications', label: t('patient.notifications'), icon: Bell },
    { id: 'complaints', label: t('patient.complaints'), icon: MessageSquareWarning },
    { id: 'settings', label: t('patient.settings'), icon: Settings },
  ];

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await api.put('/patient/profile', {
        fullName: profileForm.fullName,
        mobile: profileForm.mobile,
        contactEmail: profileForm.contactEmail,
        address: profileForm.address,
        dob: profileForm.dob,
        gender: profileForm.gender,
        emergencyContact: profileForm.emergencyContact,
        bloodGroup: profileForm.bloodGroup,
      });
      notify('Profile updated. Existing past appointments retain their original snapshots.', 'success');
      await loadAll();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCancelAppointment = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await api.post(`/patient/appointments/${cancelTarget.appointmentId}/cancel`, {
        reason: 'Cancelled by patient via Patient Portal',
      });
      notify('Appointment cancelled. Refund policy applied where eligible.', 'success');
      setCancelTarget(null);
      await loadAll();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setCancelling(false);
    }
  };

  const handleRemainingPayment = async (e) => {
    e.preventDefault();
    if (!payModalApt) return;
    const remaining = Math.max(0, Number(payModalApt.consultationFee) - Number(payModalApt.totalPaid || 0));
    const stage = Number(payModalApt.totalPaid || 0) === 0 ? 'advance_50' : 'balance_50';
    const amount = stage === 'advance_50' ? payModalApt.advanceRequired : remaining;
    setSubmittingPay(true);
    try {
      await api.post('/payments/submit', {
        appointmentId: payModalApt.appointmentId,
        stage,
        amount,
        method: 'UPI_MANUAL',
        utrNumber: payUtr,
      });
      notify('Payment reference submitted for Admin verification.', 'success');
      setPayModalApt(null);
      setPayUtr('');
      await loadAll();
    } catch (err) {
      notify(getApiError(err), 'error');
    } finally {
      setSubmittingPay(false);
    }
  };

  const downloadQrPng = () => {
    const canvas = qrCanvasRef.current?.querySelector('canvas');
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dashData?.patient?.patientId || 'medinest-qr'}.png`;
    a.click();
  };

  const patient = dashData?.patient;
  const stats = dashData?.stats || {};

  const nonCancelledApts = appointments.filter((a) => a.status !== 'Cancelled');
  const scheduledApts = appointments.filter((a) => !['Completed', 'Cancelled'].includes(a.status));
  const completedApts = appointments.filter((a) => a.status === 'Completed');
  const cancelledApts = appointments.filter((a) => a.status === 'Cancelled');
  const allPayments = billingData.payments || [];
  const verifiedPays = allPayments.filter((p) => ['Verified', 'Paid', 'Succeeded', 'Completed'].includes(p.status));
  const pendingPays = allPayments.filter((p) => ['Pending Verification', 'Pending', 'Processing'].includes(p.status));
  const cancelledPays = allPayments.filter((p) => ['Cancelled', 'Failed', 'Rejected', 'Refunded'].includes(p.status));

  const aptPaidTotal = nonCancelledApts.reduce((s, a) => s + Number(a.totalPaid || 0), 0);
  const aptFeeTotal = nonCancelledApts.reduce((s, a) => s + Number(a.consultationFee || 0), 0);
  const labFeeTotal = labBookings.filter((b) => b.status !== 'Cancelled').reduce((s, b) => s + Number(b.price || 0), 0);
  const verifiedPaySum = verifiedPays.reduce((s, p) => s + Number(p.amount || 0), 0);

  const totalPayable = aptFeeTotal + labFeeTotal;
  const totalPaidAmount = verifiedPays.length > 0 ? Math.max(verifiedPaySum, aptPaidTotal) : aptPaidTotal;
  const paymentsMadeCount = verifiedPays.length > 0 ? verifiedPays.length : nonCancelledApts.filter((a) => Number(a.totalPaid || 0) > 0).length;
  const paidPercentage = totalPayable > 0 ? Math.min(100, Math.round((totalPaidAmount / totalPayable) * 100)) : 0;

  const cancelledAptIds = new Set(cancelledPays.map((p) => p.appointmentId).filter(Boolean));
  const extraCancelledApts = cancelledApts.filter((a) => !cancelledAptIds.has(a.appointmentId));
  const cancelledPaymentsCount = cancelledPays.length + extraCancelledApts.length;
  const cancelledAmount = cancelledPays.reduce((s, p) => s + Number(p.amount || 0), 0)
    + extraCancelledApts.reduce((s, a) => s + Number(a.totalPaid || 0), 0);

  const renderPaymentBreakdownCard = () => (
    <div className="card-surface p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">Comprehensive Payment Summary</h2>
        <StatusBadge status={paidPercentage === 100 ? 'Paid' : paidPercentage > 0 ? 'Pending' : 'Unpaid'} />
      </div>
      <div className="mb-4 h-2.5 w-full overflow-hidden rounded-lg border border-line bg-canvas">
        <div className="h-full bg-success transition-all" style={{ width: `${paidPercentage}%` }} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-line bg-canvas p-3">
          <p className="text-[11px] font-semibold uppercase text-ink-muted">Payments Made</p>
          <p className="mt-1 text-xl font-bold text-ink">{paymentsMadeCount}</p>
          <p className="text-[11px] text-ink-muted">{pendingPays.length} pending verification</p>
        </div>
        <div className="rounded-lg border border-line bg-canvas p-3">
          <p className="text-[11px] font-semibold uppercase text-ink-muted">Total Amount Paid</p>
          <p className="mt-1 text-xl font-bold text-success">Rs. {totalPaidAmount}</p>
          <p className="text-[11px] text-ink-muted">Out of Rs. {totalPayable}</p>
        </div>
        <div className="rounded-lg border border-line bg-canvas p-3">
          <p className="text-[11px] font-semibold uppercase text-ink-muted">Percentage Paid</p>
          <p className="mt-1 text-xl font-bold text-ink">{paidPercentage}%</p>
          <p className="text-[11px] text-ink-muted">Remaining: Rs. {Math.max(0, totalPayable - totalPaidAmount)}</p>
        </div>
        <div className="rounded-lg border border-line bg-canvas p-3">
          <p className="text-[11px] font-semibold uppercase text-ink-muted">Cancelled Payments</p>
          <p className={`mt-1 text-xl font-bold ${cancelledPaymentsCount > 0 ? 'text-danger' : 'text-ink'}`}>{cancelledPaymentsCount}</p>
          <p className="text-[11px] text-ink-muted">Cancelled value: Rs. {cancelledAmount}</p>
        </div>
      </div>
    </div>
  );

  return (
    <DashboardShell
      title={navItems.find((i) => i.id === activeTab)?.label || 'Patient Portal'}
      roleLabel={`Patient (${patient?.patientId || '...'})`}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={switchTab}
    >
      {loading && !dashData ? (
        <CardGridSkeleton count={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadAll} />
      ) : (
        <>
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                {[
                  { label: 'Total Appointments', val: stats.totalAppointments ?? appointments.length ?? 0 },
                  { label: 'Scheduled / Upcoming', val: stats.upcomingAppointments ?? scheduledApts.length ?? 0 },
                  { label: 'Lab Tests', val: labBookings.length ?? 0 },
                  { label: 'Lab Reports Ready', val: stats.availableReports ?? (historyData.labReports || []).length ?? 0 },
                  { label: 'Payments Made', val: paymentsMadeCount },
                  { label: 'Cancelled Payments', val: cancelledPaymentsCount },
                ].map((c) => (
                  <div key={c.label} className="card-surface p-4">
                    <p className="text-xs font-semibold text-ink-muted">{c.label}</p>
                    <p className="mt-2 text-2xl font-extrabold text-ink">{c.val}</p>
                  </div>
                ))}
              </div>

              {renderPaymentBreakdownCard()}

              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => switchTab('profile')} className="btn-primary text-xs">
                  My 360 Profile
                </button>
                <button type="button" onClick={() => switchTab('book')} className="btn-secondary text-xs">
                  Book Appointment
                </button>
                <button type="button" onClick={() => switchTab('queue')} className="btn-secondary text-xs">
                  Live Queue Status
                </button>
                <button type="button" onClick={() => switchTab('prescriptions')} className="btn-secondary text-xs">
                  Prescriptions ({stats.activePrescriptions ?? (historyData.prescriptions || []).length ?? 0})
                </button>
                <button type="button" onClick={() => switchTab('qr')} className="btn-secondary text-xs">
                  My QR Code
                </button>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="card-surface p-5">
                  <h2 className="text-base font-bold text-ink">Next Appointment</h2>
                  {dashData?.nextAppointment ? (
                    <div className="mt-3 space-y-2 rounded-lg border border-line bg-canvas p-4 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-ink">{dashData.nextAppointment.doctorName}</span>
                        <StatusBadge status={dashData.nextAppointment.status} />
                      </div>
                      <p className="text-xs text-ink-muted">
                        {dashData.nextAppointment.date} | {dashData.nextAppointment.slotLabel}
                      </p>
                      <p className="text-xs">
                        Payment: <strong>{dashData.nextAppointment.paymentStatus}</strong> (Paid Rs.{' '}
                        {dashData.nextAppointment.totalPaid} / Rs. {dashData.nextAppointment.consultationFee})
                      </p>
                    </div>
                  ) : (
                    <p className="mt-3 text-sm text-ink-muted">Scheduled appointments: <strong>0</strong> (none booked yet).</p>
                  )}
                </div>

                <div className="card-surface p-5">
                  <h2 className="text-base font-bold text-ink">Recent Notifications</h2>
                  {notifications.length === 0 ? (
                    <p className="mt-3 text-sm text-ink-muted">No recent notifications.</p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {notifications.slice(0, 4).map((n) => (
                        <div key={n.notificationId} className="rounded-lg border border-line bg-canvas p-3 text-xs">
                          <p className="font-bold text-ink">{n.title}</p>
                          <p className="mt-0.5 text-ink-muted">{n.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'profile' && (() => {
            const pendingLabReqs = labBookings.filter((b) => !['Completed', 'Cancelled'].includes(b.status));
            const readyReports = historyData.labReports || [];
            const openComplaints = complaints.filter((c) => !['Resolved', 'Closed'].includes(c.status));
            return (
              <div className="space-y-5">
                <div className="card-surface p-5">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                    <div>
                      <h2 className="text-lg font-bold text-ink">{patient?.fullName || 'My Patient Profile'}</h2>
                      <p className="text-xs text-ink-muted">
                        Patient ID: <strong>{patient?.patientId}</strong> | Email: <strong>{patient?.authEmail || userRecord?.email}</strong> | Mobile: <strong>{patient?.mobile || 'Not set'}</strong>
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        Blood Group: <strong>{patient?.bloodGroup || 'Not set'}</strong> | Gender: <strong>{patient?.gender || 'Not set'}</strong> | Emergency Contact: <strong>{patient?.emergencyContact || 'Not set'}</strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => switchTab('book')} className="btn-primary text-xs">Book Appointment</button>
                      <button type="button" onClick={() => switchTab('lab')} className="btn-secondary text-xs">Lab & Reports</button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-lg border border-line bg-canvas p-3">
                      <p className="text-[11px] font-semibold uppercase text-ink-muted">Total Bookings</p>
                      <p className="mt-1 text-2xl font-bold text-ink">{appointments.length}</p>
                      <p className="text-[11px] text-ink-muted">{scheduledApts.length} scheduled | {completedApts.length} completed | {cancelledApts.length} cancelled</p>
                    </div>
                    <div className="rounded-lg border border-line bg-canvas p-3">
                      <p className="text-[11px] font-semibold uppercase text-ink-muted">Lab Tests & Reports</p>
                      <p className="mt-1 text-2xl font-bold text-ink">{labBookings.length}</p>
                      <p className="text-[11px] text-ink-muted">{pendingLabReqs.length} pending | {readyReports.length} reports ready</p>
                    </div>
                    <div className="rounded-lg border border-line bg-canvas p-3">
                      <p className="text-[11px] font-semibold uppercase text-ink-muted">Payments ({paidPercentage}%)</p>
                      <p className="mt-1 text-2xl font-bold text-ink">{paymentsMadeCount} Paid</p>
                      <p className="text-[11px] text-ink-muted">Rs. {totalPaidAmount} paid | {cancelledPaymentsCount} cancelled</p>
                    </div>
                    <div className="rounded-lg border border-line bg-canvas p-3">
                      <p className="text-[11px] font-semibold uppercase text-ink-muted">Prescriptions & Requests</p>
                      <p className="mt-1 text-2xl font-bold text-ink">{(historyData.prescriptions || []).length}</p>
                      <p className="text-[11px] text-ink-muted">{openComplaints.length} pending request(s)</p>
                    </div>
                  </div>
                </div>

                {renderPaymentBreakdownCard()}

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="card-surface p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-ink">My Appointments & Schedule ({appointments.length})</h3>
                      <button type="button" onClick={() => switchTab('appointments')} className="text-xs font-semibold text-primary hover:underline">Manage All</button>
                    </div>
                    {appointments.length === 0 ? (
                      <p className="text-xs text-ink-muted">Appointments Scheduled: <strong>0</strong> (no bookings made yet).</p>
                    ) : (
                      <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                        {appointments.map((apt) => (
                          <div key={apt.appointmentId} className="rounded-lg border border-line bg-canvas p-3 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-ink">{apt.doctorName}</span>
                              <StatusBadge status={apt.status} />
                            </div>
                            <p className="mt-1 text-ink-muted">
                              {apt.departmentName} | Date: <strong>{apt.date || apt.appointmentDate}</strong> at <strong>{apt.slotLabel || apt.slotTime}</strong>
                            </p>
                            <p className="mt-0.5 text-ink-muted">
                              Payment: <strong>{apt.paymentStatus || (Number(apt.totalPaid || 0) >= Number(apt.consultationFee || 0) ? 'Paid' : 'Pending')}</strong> (Rs. {apt.totalPaid || 0} / Rs. {apt.consultationFee || 0})
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="card-surface p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-ink">Lab Tests ({labBookings.length}), Reports ({readyReports.length}) & Payments ({allPayments.length})</h3>
                      <button type="button" onClick={() => switchTab('lab')} className="text-xs font-semibold text-primary hover:underline">Open Lab Tab</button>
                    </div>
                    {labBookings.length === 0 && readyReports.length === 0 && allPayments.length === 0 && openComplaints.length === 0 ? (
                      <p className="text-xs text-ink-muted">Lab Tests: <strong>0</strong> | Lab Reports: <strong>0</strong> | Payments: <strong>0</strong> | Pending Requests: <strong>0</strong>.</p>
                    ) : (
                      <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                        {readyReports.map((rep) => (
                          <div key={rep.reportId} className="rounded-lg border border-line bg-canvas p-3 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-ink">Report: {rep.testName || rep.title}</span>
                              <StatusBadge status={rep.status || 'Completed'} />
                            </div>
                            <p className="mt-1 text-ink-muted">Summary: {rep.summary || rep.findings || 'Report published by lab'}</p>
                            {rep.reportUrl && (
                              <a href={rep.reportUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block font-semibold text-primary underline">Open Report File</a>
                            )}
                          </div>
                        ))}
                        {pendingLabReqs.map((lb) => (
                          <div key={lb.labBookingId} className="rounded-lg border border-line bg-canvas p-3 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-ink">Lab Request: {lb.testName}</span>
                              <StatusBadge status={lb.status} />
                            </div>
                            <p className="mt-1 text-ink-muted">Scheduled: {lb.scheduledDate} | {lb.homeSampleCollection ? 'Home Sample Collection' : 'Hospital Lab'}</p>
                          </div>
                        ))}
                        {allPayments.map((p) => (
                          <div key={p.paymentId} className="rounded-lg border border-line bg-canvas p-3 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-ink">Payment {p.paymentId}</span>
                              <StatusBadge status={p.status} />
                            </div>
                            <p className="mt-1 text-ink-muted">Amount: Rs. {Number(p.amount || 0)} | Method: {p.method || 'UPI'} | Apt: {p.appointmentId || 'N/A'}</p>
                          </div>
                        ))}
                        {openComplaints.map((c) => (
                          <div key={c.complaintId} className="rounded-lg border border-line bg-canvas p-3 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-ink">Request: {c.category}</span>
                              <StatusBadge status={c.status} />
                            </div>
                            <p className="mt-1 text-ink-muted">{c.description}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <form onSubmit={handleSaveProfile} className="card-surface max-w-3xl space-y-4 p-6">
                  <div className="border-b border-line pb-3">
                    <h3 className="text-base font-bold text-ink">Edit Personal Details</h3>
                    <p className="text-xs text-ink-muted">Update your contact information, emergency contact, and medical profile details.</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">Full Name</label>
                      <input type="text" className="input-field" value={profileForm.fullName || ''} onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })} required />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">Mobile Number</label>
                      <input type="tel" className="input-field" value={profileForm.mobile || ''} onChange={(e) => setProfileForm({ ...profileForm, mobile: e.target.value })} required />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">Contact Email</label>
                      <input type="email" className="input-field" value={profileForm.contactEmail || ''} onChange={(e) => setProfileForm({ ...profileForm, contactEmail: e.target.value })} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">Date of Birth</label>
                      <input type="date" className="input-field" value={profileForm.dob || ''} onChange={(e) => setProfileForm({ ...profileForm, dob: e.target.value })} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">Gender</label>
                      <select className="input-field" value={profileForm.gender || 'Male'} onChange={(e) => setProfileForm({ ...profileForm, gender: e.target.value })}>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                        <option value="Prefer not to say">Prefer not to say</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-ink">Blood Group</label>
                      <input type="text" className="input-field" value={profileForm.bloodGroup || ''} onChange={(e) => setProfileForm({ ...profileForm, bloodGroup: e.target.value })} />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-ink">Residential Address</label>
                      <input type="text" className="input-field" value={profileForm.address || ''} onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })} />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-ink">Emergency Contact</label>
                      <input type="text" className="input-field" value={profileForm.emergencyContact || ''} onChange={(e) => setProfileForm({ ...profileForm, emergencyContact: e.target.value })} />
                    </div>
                  </div>
                  <button type="submit" disabled={savingProfile} className="btn-primary">
                    {savingProfile ? 'Saving...' : t('common.save')}
                  </button>
                </form>
              </div>
            );
          })()}

          {activeTab === 'book' && (
            <PatientBookingFlow
              patient={patient}
              initialDoctorId={searchParams.get('doctorId') || ''}
              initialDate={searchParams.get('date') || ''}
              initialSlot={searchParams.get('slot') || ''}
              onBooked={async () => {
                await loadAll();
                switchTab('appointments');
              }}
            />
          )}

          {activeTab === 'appointments' && (
            <div className="space-y-4">
              {appointments.length === 0 ? (
                <EmptyState
                  title="No appointments yet"
                  description="Book an appointment with a specialist to get started."
                  action={<button type="button" onClick={() => switchTab('book')} className="btn-primary text-xs">Book Appointment</button>}
                />
              ) : (
                appointments.map((apt) => {
                  const remaining = Math.max(0, Number(apt.consultationFee) - Number(apt.totalPaid || 0));
                  const scheduledMs = new Date(`${apt.date}T${apt.slotStart}:00`).getTime();
                  const canCancel =
                    !['Completed', 'Cancelled', 'In Consultation'].includes(apt.status) &&
                    (scheduledMs - Date.now()) / 3600000 >= 24;

                  return (
                    <div key={apt.appointmentId} className="card-surface flex flex-wrap items-center justify-between gap-4 p-5">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-ink">{apt.appointmentId}</span>
                          <StatusBadge status={apt.status} />
                          <StatusBadge status={apt.paymentStatus} />
                        </div>
                        <p className="text-sm font-semibold text-primary-deep">
                          {apt.doctorName} ({apt.departmentName})
                        </p>
                        <p className="text-xs text-ink-muted">
                          Date: {apt.date} | Slot: {apt.slotLabel} | Booked as: {apt.patientSnapshot?.fullName || apt.patientName}
                        </p>
                        <p className="text-xs">
                          Fee: Rs. {apt.consultationFee} | Paid: Rs. {apt.totalPaid || 0} | Remaining: Rs. {remaining}
                        </p>
                        <div className="flex items-center gap-3 pt-1">
                          <div className="rounded border border-line bg-white p-1.5">
                            <QRCodeCanvas
                              value={`${window.location.origin}/booking.html?id=${encodeURIComponent(apt.appointmentId)}`}
                              size={72}
                              level="M"
                            />
                          </div>
                          <span className="text-[11px] text-ink-muted">Unique Booking QR (person, service, and total paid)</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {remaining > 0 && apt.status !== 'Cancelled' ? (
                          <button type="button" onClick={() => setPayModalApt(apt)} className="btn-primary px-3 py-1.5 text-xs">
                            {Number(apt.totalPaid || 0) === 0 ? `Pay 50% Advance (Rs. ${apt.advanceRequired})` : `Pay Remaining 50% (Rs. ${remaining})`}
                          </button>
                        ) : null}
                        {canCancel ? (
                          <button type="button" onClick={() => setCancelTarget(apt)} className="btn-secondary px-3 py-1.5 text-xs text-danger hover:bg-red-50">
                            Cancel Appointment
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'queue' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-ink">Live Queue Status</h2>
                <button type="button" onClick={loadAll} className="btn-secondary px-3 py-1.5 text-xs">
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh Queue
                </button>
              </div>
              {queueItems.length === 0 ? (
                <EmptyState title="No active queue appointments" description="Your confirmed appointments for upcoming dates appear here." />
              ) : (
                queueItems.map((q) => (
                  <div key={q.appointmentId} className="card-surface p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                      <div>
                        <p className="text-base font-bold text-ink">{q.doctorName}</p>
                        <p className="text-xs text-ink-muted">{q.appointmentId} | {q.date} | {q.slotLabel}</p>
                      </div>
                      <StatusBadge status={q.status} />
                    </div>
                    {!q.fullPaymentVerified ? (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
                        <div className="flex items-start gap-2.5 text-sm text-amber-900">
                          <Lock className="mt-0.5 h-5 w-5 shrink-0" />
                          <div>
                            <p className="font-bold">Queue Position Locked (100% Payment Required)</p>
                            <p className="mt-0.5 text-xs">{q.queueLockedMessage}</p>
                            <p className="mt-1 text-xs font-semibold">
                              Paid: Rs. {q.totalPaid} / Rs. {q.consultationFee} | Remaining: Rs. {q.remainingAmount}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const fullApt = appointments.find((a) => a.appointmentId === q.appointmentId);
                            if (fullApt) setPayModalApt(fullApt);
                          }}
                          className="btn-primary text-xs"
                        >
                          Pay Remaining Rs. {q.remainingAmount}
                        </button>
                      </div>
                    ) : (
                      <div className="mt-4 grid gap-3 sm:grid-cols-4">
                        <div className="rounded-lg bg-mint p-3">
                          <p className="text-xs text-primary-deep">Your Token</p>
                          <p className="text-xl font-extrabold text-ink">#{q.tokenNumber || 'Pending Check-In'}</p>
                        </div>
                        <div className="rounded-lg bg-canvas p-3">
                          <p className="text-xs text-ink-muted">Current Serving</p>
                          <p className="text-xl font-extrabold text-ink">#{q.currentServingToken || '-'}</p>
                        </div>
                        <div className="rounded-lg bg-canvas p-3">
                          <p className="text-xs text-ink-muted">Patients Ahead</p>
                          <p className="text-xl font-extrabold text-ink">{q.patientsAhead}</p>
                        </div>
                        <div className="rounded-lg bg-canvas p-3">
                          <p className="text-xs text-ink-muted">Estimated Wait</p>
                          <p className="text-xl font-extrabold text-ink">{q.estimatedWaitingMinutes} mins</p>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'records' && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-ink">Chronological Medical Records</h2>
              {historyData.medicalRecords.length === 0 ? (
                <EmptyState title="No clinical records yet" description="Your consultation notes and diagnoses will appear here." />
              ) : (
                historyData.medicalRecords.map((rec) => (
                  <div key={rec.recordId} className="card-surface p-5">
                    <div className="flex flex-wrap justify-between gap-2 text-xs text-ink-muted">
                      <span>Record: <strong>{rec.recordId}</strong> | Appointment: {rec.appointmentId}</span>
                      <span>{(rec.createdAt || '').slice(0, 10)}</span>
                    </div>
                    <p className="mt-2 text-base font-bold text-ink">Diagnosis: {rec.diagnosis}</p>
                    <p className="mt-1 text-sm text-ink-muted">{rec.clinicalNotes}</p>
                    <p className="mt-2 text-xs text-primary-deep">Doctor: {rec.doctorName} | Follow-up: {rec.followUpDate || 'None'}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'prescriptions' && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-ink">Prescription History</h2>
              {historyData.prescriptions.length === 0 ? (
                <EmptyState title="No prescriptions yet" description="Prescriptions issued after your consultations remain saved here." />
              ) : (
                historyData.prescriptions.map((rx) => (
                  <div key={rx.prescriptionId} className="card-surface p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-base font-bold text-ink">
                          {rx.prescriptionId} - {rx.diagnosis}
                        </p>
                        <p className="text-xs text-ink-muted">
                          Dr. {rx.doctorName} ({rx.departmentName}) | Date: {rx.prescriptionDate} | Appointment: {rx.appointmentId}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => downloadPrescriptionPdf(rx, hospitalSettings)}
                        className="btn-primary px-3 py-1.5 text-xs"
                      >
                        <Download className="h-3.5 w-3.5" /> Download Prescription PDF
                      </button>
                    </div>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-line text-ink-muted">
                            <th className="py-2">Medicine</th>
                            <th className="py-2">Dosage</th>
                            <th className="py-2">Frequency</th>
                            <th className="py-2">Duration</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(rx.medicines || []).map((m, idx) => (
                            <tr key={idx} className="border-b border-line/60">
                              <td className="py-2 font-semibold">{m.name}</td>
                              <td className="py-2">{m.dosage}</td>
                              <td className="py-2">{m.frequency}</td>
                              <td className="py-2">{m.duration}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'reminders' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/patient/reminders', reminderForm);
                    notify('Medicine reminder saved.', 'success');
                    setReminderForm({ medicineName: '', dosage: '', timeLabel: '', notes: '' });
                    await loadAll();
                  } catch (err) {
                    notify(getApiError(err), 'error');
                  }
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-base font-bold text-ink">Add Medicine Reminder</h2>
                <input type="text" placeholder="Medicine Name" className="input-field" value={reminderForm.medicineName} onChange={(e) => setReminderForm({ ...reminderForm, medicineName: e.target.value })} required />
                <input type="text" placeholder="Dosage (e.g., 1 tablet)" className="input-field" value={reminderForm.dosage} onChange={(e) => setReminderForm({ ...reminderForm, dosage: e.target.value })} required />
                <input type="text" placeholder="Schedule (e.g., 08:00 AM After Breakfast)" className="input-field" value={reminderForm.timeLabel} onChange={(e) => setReminderForm({ ...reminderForm, timeLabel: e.target.value })} required />
                <button type="submit" className="btn-primary text-xs">Save Reminder</button>
              </form>
              <div className="space-y-3">
                {reminders.length === 0 ? (
                  <EmptyState title="No medicine reminders" />
                ) : (
                  reminders.map((r) => (
                    <div key={r.reminderId} className="card-surface p-4 text-sm">
                      <p className="font-bold text-ink">{r.medicineName} ({r.dosage})</p>
                      <p className="text-xs text-primary-deep">{r.timeLabel}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'lab' && (
            <div className="space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/lab/bookings', labBookForm);
                    notify('Laboratory test request submitted.', 'success');
                    setLabBookForm({ testId: '', scheduledDate: new Date().toISOString().slice(0, 10), homeSampleCollection: false, collectionAddress: '', notes: '' });
                    await loadAll();
                  } catch (err) {
                    notify(getApiError(err), 'error');
                  }
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-lg font-bold text-ink">Request Laboratory Test / Home Sample Collection</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <select className="input-field" value={labBookForm.testId} onChange={(e) => setLabBookForm({ ...labBookForm, testId: e.target.value })} required>
                    <option value="">Select Diagnostic Test</option>
                    {labServices.map((l) => (
                      <option key={l.labServiceId} value={l.labServiceId}>{l.name} (Rs. {l.price})</option>
                    ))}
                  </select>
                  <input type="date" className="input-field" value={labBookForm.scheduledDate} onChange={(e) => setLabBookForm({ ...labBookForm, scheduledDate: e.target.value })} required />
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-ink">
                  <input type="checkbox" checked={labBookForm.homeSampleCollection} onChange={(e) => setLabBookForm({ ...labBookForm, homeSampleCollection: e.target.checked })} />
                  Request Home Sample Collection
                </label>
                {labBookForm.homeSampleCollection ? (
                  <input type="text" placeholder="Collection Address" className="input-field" value={labBookForm.collectionAddress} onChange={(e) => setLabBookForm({ ...labBookForm, collectionAddress: e.target.value })} required />
                ) : null}
                <button type="submit" className="btn-primary text-xs">Request Lab Test</button>
              </form>

              {labBookings.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-base font-bold text-ink">My Lab Bookings</h3>
                  {labBookings.map((b) => (
                    <div key={b.labBookingId} className="card-surface flex justify-between p-4 text-xs">
                      <span><strong>{b.labBookingId}</strong> - {b.testName} ({b.scheduledDate})</span>
                      <StatusBadge status={b.status} />
                    </div>
                  ))}
                </div>
              ) : null}

              <h2 className="text-lg font-bold text-ink">Verified Diagnostic Reports</h2>
              {historyData.labReports.length === 0 ? (
                <EmptyState title="No verified lab reports published yet" />
              ) : (
                historyData.labReports.map((rep) => (
                  <div key={rep.labReportId} className="card-surface p-4 text-sm">
                    <p className="font-bold">{rep.testName} - {rep.summary}</p>
                    <p className="text-xs text-ink-muted">Published: {rep.publishedAt}</p>
                    {rep.observations ? <p className="mt-1 text-xs">{rep.observations}</p> : null}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'teleconsult' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/teleconsultations', teleForm);
                    notify('Teleconsultation session scheduled.', 'success');
                    setTeleForm({ doctorId: '', scheduledDate: new Date().toISOString().slice(0, 10), scheduledTime: '11:00', topic: '' });
                    await loadAll();
                  } catch (err) {
                    notify(getApiError(err), 'error');
                  }
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-base font-bold text-ink">Schedule Online Teleconsultation</h2>
                <select className="input-field" value={teleForm.doctorId} onChange={(e) => setTeleForm({ ...teleForm, doctorId: e.target.value })} required>
                  <option value="">Select Doctor</option>
                  {doctors.map((d) => <option key={d.doctorId} value={d.doctorId}>{d.name} ({d.specialization})</option>)}
                </select>
                <div className="grid grid-cols-2 gap-3">
                  <input type="date" className="input-field" value={teleForm.scheduledDate} onChange={(e) => setTeleForm({ ...teleForm, scheduledDate: e.target.value })} required />
                  <input type="time" className="input-field" value={teleForm.scheduledTime} onChange={(e) => setTeleForm({ ...teleForm, scheduledTime: e.target.value })} required />
                </div>
                <input type="text" placeholder="Consultation Topic" className="input-field" value={teleForm.topic} onChange={(e) => setTeleForm({ ...teleForm, topic: e.target.value })} required />
                <button type="submit" className="btn-primary text-xs">Request Teleconsultation</button>
              </form>

              <div className="space-y-3">
                {teleconsultations.length === 0 ? (
                  <EmptyState title="No teleconsultations scheduled" />
                ) : (
                  teleconsultations.map((tc) => (
                    <div key={tc.teleId} className="card-surface p-4 text-sm">
                      <div className="flex justify-between">
                        <span className="font-bold text-ink">{tc.doctorName} ({tc.teleId})</span>
                        <StatusBadge status={tc.status} />
                      </div>
                      <p className="text-xs text-ink-muted">{tc.scheduledDate} at {tc.scheduledTime} | {tc.topic}</p>
                      <p className="mt-2 rounded bg-mint/50 p-2 font-mono text-xs text-primary-deep">
                        Private Room Code: {tc.sessionRoomCode}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'discharges' && (
            <div className="space-y-3">
              <h2 className="text-lg font-bold text-ink">Approved Discharge Summaries</h2>
              {discharges.length === 0 ? (
                <EmptyState title="No discharge summaries on file" />
              ) : (
                discharges.map((dsc) => (
                  <div key={dsc.dischargeId} className="card-surface flex flex-wrap items-center justify-between gap-4 p-5 text-sm">
                    <div>
                      <p className="font-bold text-ink">{dsc.dischargeId} - {dsc.finalDiagnosis}</p>
                      <p className="text-xs text-ink-muted">Doctor: {dsc.doctorName} | Discharged: {(dsc.dischargedAt || '').slice(0, 10)}</p>
                    </div>
                    <button type="button" onClick={() => downloadDischargeSummaryPdf(dsc, hospitalSettings)} className="btn-primary px-3 py-1.5 text-xs">
                      <Download className="h-3.5 w-3.5" /> Download Summary PDF
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'assistant' && <AiHealthAssistant embedded />}

          {activeTab === 'billing' && (
            <div className="space-y-6">
              <h2 className="text-lg font-bold text-ink">Invoices & Payment History</h2>
              {billingData.invoices.length === 0 ? (
                <EmptyState title="No invoices generated yet" />
              ) : (
                <div className="space-y-3">
                  {billingData.invoices.map((inv) => (
                    <div key={inv.invoiceNumber} className="card-surface flex flex-wrap items-center justify-between gap-4 p-5">
                      <div>
                        <p className="text-sm font-bold text-ink">{inv.invoiceNumber} ({inv.appointmentId})</p>
                        <p className="text-xs text-ink-muted">
                          {inv.doctorName} | {inv.appointmentDate} | Paid: Rs. {inv.totalPaid} / Rs. {inv.consultationFee}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={inv.paymentStatus} />
                        <button
                          type="button"
                          onClick={() => downloadInvoicePdf(inv, hospitalSettings)}
                          className="btn-secondary px-3 py-1.5 text-xs"
                        >
                          <Download className="h-3.5 w-3.5" /> Invoice PDF
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {billingData.refunds.length > 0 ? (
                <div className="card-surface p-5">
                  <h3 className="text-base font-bold text-ink">Cancellation & Refund History</h3>
                  <div className="mt-3 space-y-2 text-xs">
                    {billingData.refunds.map((r) => (
                      <div key={r.refundId} className="flex justify-between border-b border-line pb-2">
                        <span>{r.refundId} ({r.appointmentId}) - 90% Refund: Rs. {r.refundAmount}</span>
                        <StatusBadge status={r.status} />
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {activeTab === 'qr' && (
            <div className="card-surface mx-auto max-w-md p-8 text-center">
              <h2 className="text-xl font-extrabold text-ink">MediNest Patient Identification Card</h2>
              <p className="mt-1 text-xs text-ink-muted">Present this QR code at Hospital Reception for fast check-in.</p>
              <div ref={qrCanvasRef} className="my-6 inline-block rounded-xl border border-line bg-white p-5">
                <QRCodeCanvas value={patient?.qrToken || `MEDINEST:PATIENT:${patient?.patientId}`} size={190} level="M" />
              </div>
              <p className="text-base font-extrabold text-primary-deep">{patient?.fullName}</p>
              <p className="text-sm font-bold text-ink">{patient?.patientId}</p>
              <p className="mt-1 text-xs text-ink-muted">QR stores only your Patient reference ID. Medical data remains private.</p>
              <div className="no-print mt-6 flex justify-center gap-3">
                <button type="button" onClick={downloadQrPng} className="btn-primary text-xs">
                  <Download className="h-4 w-4" /> Download QR
                </button>
                <button type="button" onClick={() => window.print()} className="btn-secondary text-xs">
                  <Printer className="h-4 w-4" /> Print Card
                </button>
              </div>
            </div>
          )}

          {activeTab === 'family' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/patient/family', familyForm);
                    notify('Family member saved.', 'success');
                    setFamilyForm({ name: '', relationship: '', dob: '', gender: 'Male', mobile: '', consentGranted: false });
                    await loadAll();
                  } catch (err) {
                    notify(getApiError(err), 'error');
                  }
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-base font-bold text-ink">Add Family Member</h2>
                <p className="text-xs text-ink-muted">Medical records of family members remain isolated unless explicit authorization is granted.</p>
                <input type="text" placeholder="Full Name" className="input-field" value={familyForm.name} onChange={(e) => setFamilyForm({ ...familyForm, name: e.target.value })} required />
                <input type="text" placeholder="Relationship (e.g., Mother, Child)" className="input-field" value={familyForm.relationship} onChange={(e) => setFamilyForm({ ...familyForm, relationship: e.target.value })} required />
                <div className="grid grid-cols-2 gap-3">
                  <input type="date" className="input-field" value={familyForm.dob} onChange={(e) => setFamilyForm({ ...familyForm, dob: e.target.value })} required />
                  <select className="input-field" value={familyForm.gender} onChange={(e) => setFamilyForm({ ...familyForm, gender: e.target.value })}>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <input type="tel" placeholder="Mobile Number" className="input-field" value={familyForm.mobile} onChange={(e) => setFamilyForm({ ...familyForm, mobile: e.target.value })} required />
                <button type="submit" className="btn-primary text-xs">Add Member</button>
              </form>
              <div className="space-y-3">
                {familyMembers.length === 0 ? (
                  <EmptyState title="No family members added" />
                ) : (
                  familyMembers.map((m) => (
                    <div key={m.memberId} className="card-surface flex items-center justify-between p-4 text-sm">
                      <div>
                        <p className="font-bold text-ink">{m.name} ({m.relationship})</p>
                        <p className="text-xs text-ink-muted">DOB: {m.dob} | {m.mobile}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.delete(`/patient/family/${m.memberId}`);
                          await loadAll();
                        }}
                        className="btn-secondary px-2.5 py-1 text-xs text-danger"
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'emergency' && (
            <div className="card-surface max-w-2xl space-y-3 border-red-200 bg-red-50/40 p-6">
              <h2 className="text-xl font-bold text-danger">24x7 Emergency Assistance</h2>
              <p className="text-sm text-ink">Emergency Desk: <strong>{hospitalSettings.emergencyPhone}</strong></p>
              <p className="text-sm text-ink">Ambulance Line: <strong>{hospitalSettings.ambulancePhone}</strong></p>
              <p className="text-sm text-ink-muted">{hospitalSettings.address}</p>
            </div>
          )}

          {activeTab === 'notifications' && (
            <div className="space-y-3">
              <h2 className="text-lg font-bold text-ink">Notification Center (1-Month Retention)</h2>
              {notifications.length === 0 ? (
                <EmptyState title="No active notifications" />
              ) : (
                notifications.map((n) => (
                  <div key={n.notificationId} className={`card-surface flex items-start justify-between gap-4 p-4 ${n.isRead ? 'opacity-70' : 'border-primary/40'}`}>
                    <div>
                      <p className="text-sm font-bold text-ink">{n.title}</p>
                      <p className="mt-1 text-xs text-ink-muted">{n.message}</p>
                      <p className="mt-1 text-[11px] text-ink-muted">{(n.createdAt || '').slice(0, 16).replace('T', ' ')}</p>
                    </div>
                    {!n.isRead ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.patch(`/patient/notifications/${n.notificationId}/read`);
                          await loadAll();
                        }}
                        className="btn-secondary px-2.5 py-1 text-xs"
                      >
                        Mark Read
                      </button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'complaints' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/patient/complaints', complaintForm);
                    notify('Complaint submitted to Hospital Administration.', 'success');
                    setComplaintForm({ category: 'General Service Issue', description: '' });
                    await loadAll();
                  } catch (err) {
                    notify(getApiError(err), 'error');
                  }
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-base font-bold text-ink">Submit Feedback or Complaint</h2>
                <select className="input-field" value={complaintForm.category} onChange={(e) => setComplaintForm({ ...complaintForm, category: e.target.value })}>
                  <option value="Staff Behaviour">Staff Behaviour</option>
                  <option value="Doctor Availability">Doctor Availability</option>
                  <option value="Waiting Time">Waiting Time</option>
                  <option value="Cleanliness">Cleanliness</option>
                  <option value="Billing Issue">Billing Issue</option>
                  <option value="General Service Issue">General Service Issue</option>
                </select>
                <textarea rows={4} placeholder="Describe your feedback or issue..." className="input-field" value={complaintForm.description} onChange={(e) => setComplaintForm({ ...complaintForm, description: e.target.value })} required />
                <button type="submit" className="btn-primary text-xs">Submit Ticket</button>
              </form>

              <div className="space-y-3">
                {complaints.length === 0 ? (
                  <EmptyState title="No submitted complaints" />
                ) : (
                  complaints.map((c) => (
                    <div key={c.complaintId} className="card-surface p-4 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-ink">{c.complaintId} ({c.category})</span>
                        <StatusBadge status={c.status} />
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">{c.description}</p>
                      {c.adminNotes ? <p className="mt-2 rounded bg-canvas p-2 text-xs text-primary-deep">Admin Note: {c.adminNotes}</p> : null}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="card-surface max-w-xl space-y-5 p-6">
              <h2 className="text-lg font-bold text-ink">Patient Account Settings</h2>
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">Interface Language (Persisted in Account)</label>
                <select className="input-field" value={language} onChange={(e) => setLanguage(e.target.value)}>
                  <option value="en">English</option>
                  <option value="bn">Bengali (বাংলা)</option>
                  <option value="hi">Hindi (हिन्दी)</option>
                </select>
              </div>
              <div className="space-y-2 rounded-lg border border-line bg-canvas p-4 text-xs">
                <p className="font-bold text-ink">Accessibility Preferences</p>
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={largeText} onChange={(e) => setLargeText(e.target.checked)} />
                  <span>Large Text Mode (Elderly-Friendly Sizing)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={highContrast} onChange={(e) => setHighContrast(e.target.checked)} />
                  <span>High Contrast Mode</span>
                </label>
              </div>
              <div className="rounded-lg border border-line bg-canvas p-4 text-xs text-ink-muted">
                <p className="font-bold text-ink">Privacy & Account Identity</p>
                <p className="mt-1">Google Sign-In Identity: {patient?.authEmail || userRecord?.email}</p>
                <p className="mt-1">Updating your contact email under My Profile does not alter your Google authentication email.</p>
              </div>
            </div>
          )}
        </>
      )}

      {/* Remaining Payment Modal */}
      {payModalApt ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <form onSubmit={handleRemainingPayment} className="card-surface w-full max-w-md space-y-4 p-6">
            <h3 className="text-lg font-bold text-ink">Submit UPI Payment Reference</h3>
            <p className="text-xs text-ink-muted">
              Appointment: <strong>{payModalApt.appointmentId}</strong> | Remaining Balance:{' '}
              <strong>Rs. {Math.max(0, Number(payModalApt.consultationFee) - Number(payModalApt.totalPaid || 0))}</strong>
            </p>
            <div className="flex flex-col items-center rounded-lg bg-mint/50 p-3 text-center text-xs">
              <p>
                Pay to UPI: <strong>{hospitalSettings.upiId || 'arghade4102h@slc'}</strong> ({hospitalSettings.upiName})
              </p>
              <div className="my-2 rounded-lg border border-line bg-white p-2">
                <QRCodeCanvas
                  value={`upi://pay?${new URLSearchParams({
                    pa: hospitalSettings.upiId || 'arghade4102h@slc',
                    pn: hospitalSettings.upiName || 'MediNest Hospital',
                    am: Math.max(0, Number(payModalApt.consultationFee) - Number(payModalApt.totalPaid || 0)).toFixed(2),
                    cu: 'INR',
                    tn: `MediNest ${payModalApt.appointmentId}`,
                  }).toString()}`}
                  size={150}
                  level="M"
                />
              </div>
              <p className="text-[11px] text-ink-muted">Scan QR to auto-fill the exact remaining balance.</p>
            </div>
            <input
              type="text"
              placeholder="Enter 12-digit UTR / Reference Number"
              className="input-field"
              value={payUtr}
              onChange={(e) => setPayUtr(e.target.value)}
              required
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPayModalApt(null)} className="btn-secondary text-xs">Cancel</button>
              <button type="submit" disabled={submittingPay} className="btn-primary text-xs">
                {submittingPay ? 'Submitting...' : 'Submit UTR'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Confirm Appointment Cancellation"
        message={`Cancel appointment ${cancelTarget?.appointmentId}? Paid amounts are eligible for a 90% refund (10% administrative deduction), processed manually within 7-14 business days.`}
        confirmLabel="Confirm Cancel"
        variant="danger"
        loading={cancelling}
        onConfirm={handleCancelAppointment}
        onCancel={() => setCancelTarget(null)}
      />
    </DashboardShell>
  );
}
