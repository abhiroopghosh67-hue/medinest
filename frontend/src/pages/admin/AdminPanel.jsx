import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Stethoscope,
  UserCheck,
  Shield,
  Building2,
  BriefcaseMedical,
  CalendarDays,
  CreditCard,
  RotateCcw,
  CalendarOff,
  BedDouble,
  FlaskConical,
  MessageSquareWarning,
  Image,
  BarChart3,
  ClipboardList,
  Database,
  Settings,
  Check,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { collection, doc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { DashboardShell } from '../../layouts/DashboardShell.jsx';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useApp } from '../../contexts/AppContext.jsx';
import { db as firestoreDb } from '../../config/firebase.js';
import { STARTER_DEPARTMENTS, STARTER_DOCTORS } from '../../config/catalogSeedData.js';
import { provisionAuthAndRoleViaFirestore } from '../../services/firebaseProvisioner.js';
import { parseImgbbInput } from '../../services/imgbbParser.js';
import { api, getApiError } from '../../services/api.js';
import { StatusBadge } from '../../components/StatusBadge.jsx';
import { CardGridSkeleton, EmptyState, ErrorState } from '../../components/Skeletons.jsx';
import { ImgbbMediaManager } from '../../components/ImgbbMediaManager.jsx';
import {
  AdminReportsView,
  AdminBackupsView,
  AdminAuditView,
  AdminSettingsView,
} from './AdminOperationsViews.jsx';

const ADMIN_PERMISSIONS = [
  'patients',
  'doctors',
  'receptionists',
  'departments',
  'services',
  'appointments',
  'payments',
  'schedules',
  'beds',
  'admissions',
  'lab',
  'reports',
  'auditLogs',
  'backups',
  'website',
  'settings',
  'medicalRecords',
  'prescriptions',
];

function AnimatedCounter({ value = 0, prefix = '' }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const target = Number(value || 0);
    const start = performance.now();
    const duration = 650;
    let rafId;
    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(target * eased));
      if (progress < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value]);
  return (
    <span>
      {prefix}
      {display.toLocaleString('en-IN')}
    </span>
  );
}

export function AdminPanel() {
  const { hasAdminPermission, userRecord } = useAuth();
  const { refreshPublicCatalog, notify } = useApp();
  const [activeTab, setActiveTab] = useState('dashboard');

  const [dash, setDash] = useState(null);
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [staff, setStaff] = useState({ receptionists: [], admins: [] });
  const [departments, setDepartments] = useState([]);
  const [services, setServices] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [payments, setPayments] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [ops, setOps] = useState({ beds: [], admissions: [], labServices: [], complaints: [], messages: [] });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Doctor Create Form (includes critical Consultation Duration -> Auto Slot Calculation)
  const [docForm, setDocForm] = useState({
    name: '',
    email: '',
    password: '',
    qualification: '',
    specialization: '',
    departmentId: '',
    experienceYears: 5,
    consultationFee: 500,
    mobile: '',
    bio: '',
    consultationDurationMinutes: 15,
    availableDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    morningStart: '10:00',
    morningEnd: '13:00',
    eveningStart: '17:00',
    eveningEnd: '20:00',
    photoInput: '',
  });

  const [recForm, setRecForm] = useState({ name: '', email: '', password: '', mobile: '', shift: 'Day Shift' });
  const [deptStaffForm, setDeptStaffForm] = useState({ name: '', email: '', password: '', mobile: '', role: 'lab', department: '' });
  const [adminForm, setAdminForm] = useState({ name: '', email: '', password: '', permissions: ['appointments', 'payments'] });
  const [deptForm, setDeptForm] = useState({ name: '', description: '', operatingHours: '09:00 AM - 08:00 PM', contact: '', imageInput: '' });
  const [svcForm, setSvcForm] = useState({ name: '', category: 'Diagnostics', description: '', price: 300, imageInput: '' });
  const [bedForm, setBedForm] = useState({ wardName: 'General Ward', bedNumber: '' });
  const [labForm, setLabForm] = useState({ name: '', category: 'Pathology', price: 450, turnaroundTime: '24 hours' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const requests = [api.get('/admin/dashboard'), api.get('/admin/departments'), api.get('/admin/services'), api.get('/admin/operations')];
      const [dRes, deptRes, svcRes, opsRes] = await Promise.all(requests);
      setDash(dRes.data);
      setDepartments(deptRes.data.departments || []);
      setServices(svcRes.data.services || []);
      setOps(opsRes.data);

      if (hasAdminPermission('patients')) {
        api.get('/admin/patients').then((r) => setPatients(r.data.patients || [])).catch(() => {});
      }
      if (hasAdminPermission('doctors')) {
        api.get('/admin/doctors').then((r) => setDoctors(r.data.doctors || [])).catch(() => {});
      }
      if (hasAdminPermission('admins')) {
        api.get('/admin/staff').then((r) => setStaff(r.data)).catch(() => {});
      }
      if (hasAdminPermission('appointments')) {
        api.get('/admin/appointments').then((r) => setAppointments(r.data.appointments || [])).catch(() => {});
      }
      if (hasAdminPermission('payments')) {
        api.get('/admin/payments').then((r) => setPayments(r.data.payments || [])).catch(() => {});
        api.get('/admin/refunds').then((r) => setRefunds(r.data.refunds || [])).catch(() => {});
      }
      if (hasAdminPermission('schedules')) {
        api.get('/admin/leaves').then((r) => setLeaves(r.data.leaves || [])).catch(() => {});
      }
    } catch (err) {
      // Static Firestore fallback when Express API is not running
      if (firestoreDb) {
        try {
          const [patS, docS, recS, admS, stfS, depS, svcS, aptS, payS] = await Promise.all([
            getDocs(collection(firestoreDb, 'patients')),
            getDocs(collection(firestoreDb, 'doctors')),
            getDocs(collection(firestoreDb, 'receptionists')),
            getDocs(collection(firestoreDb, 'admins')),
            getDocs(collection(firestoreDb, 'staff')),
            getDocs(collection(firestoreDb, 'departments')),
            getDocs(collection(firestoreDb, 'services')),
            getDocs(collection(firestoreDb, 'appointments')),
            getDocs(collection(firestoreDb, 'payments')),
          ]);
          const pats = patS.docs.map((d) => d.data());
          const docs = docS.docs.map((d) => d.data());
          const recs = recS.docs.map((d) => d.data());
          const adms = admS.docs.map((d) => d.data());
          const stfs = stfS.docs.map((d) => d.data());
          const deps = depS.docs.map((d) => d.data());
          const svcs = svcS.docs.map((d) => d.data());
          const apts = aptS.docs.map((d) => d.data());
          const pays = payS.docs.map((d) => d.data());
          setPatients(pats);
          setDoctors(docs);
          setStaff({ receptionists: recs, admins: adms, departmentStaff: stfs });
          setDepartments(deps);
          setServices(svcs);
          setAppointments(apts);
          setPayments(pays);
          setDash({
            stats: {
              totalPatients: pats.length,
              totalDoctors: docs.length,
              totalReceptionists: recs.length,
              totalAppointments: apts.length,
              todayAppointments: apts.filter((a) => a.date === new Date().toISOString().slice(0, 10)).length,
              pendingPayments: pays.filter((p) => p.status === 'Pending Verification').length,
              totalRevenue: pays.filter((p) => p.status === 'Approved').reduce((s, p) => s + Number(p.amount || 0), 0),
            },
            charts: { dailyAppointments: [], revenueByDay: [] },
            integrations: { email: { configured: false }, whatsapp: { message: 'Configure in backend/.env' } },
          });
          setLoading(false);
          return;
        } catch (fsErr) {
          setError(fsErr.message || getApiError(err, 'Unable to load Admin panel.'));
        }
      } else {
        setError(getApiError(err, 'Unable to load Admin panel.'));
      }
    } finally {
      setLoading(false);
    }
  }, [hasAdminPermission]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const allNavItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: null },
    { id: 'patients', label: 'Patient Management', icon: Users, perm: 'patients' },
    { id: 'doctors', label: 'Doctor Management', icon: Stethoscope, perm: 'doctors' },
    { id: 'receptionists', label: 'Receptionist Accounts', icon: UserCheck, perm: 'receptionists' },
    { id: 'admins', label: 'Admin & Permissions', icon: Shield, perm: 'admins' },
    { id: 'departments', label: 'Departments', icon: Building2, perm: 'departments' },
    { id: 'services', label: 'Hospital Services', icon: BriefcaseMedical, perm: 'services' },
    { id: 'appointments', label: 'Appointments', icon: CalendarDays, perm: 'appointments' },
    { id: 'payments', label: 'Payment Verification', icon: CreditCard, perm: 'payments' },
    { id: 'refunds', label: 'Refund Management', icon: RotateCcw, perm: 'payments' },
    { id: 'schedules', label: 'Leave & Schedules', icon: CalendarOff, perm: 'schedules' },
    { id: 'operations', label: 'Beds, Lab & Complaints', icon: BedDouble, perm: null },
    { id: 'media', label: 'IMGBB Media Library', icon: Image, perm: null },
    { id: 'reports', label: 'Reports & Analytics', icon: BarChart3, perm: 'reports' },
    { id: 'audit', label: 'Audit & Activity Logs', icon: ClipboardList, perm: 'auditLogs' },
    { id: 'backups', label: 'Backup & Data Export', icon: Database, perm: 'backups' },
    { id: 'settings', label: 'Hospital & Website Settings', icon: Settings, perm: 'settings' },
  ];

  const navItems = allNavItems.filter((item) => !item.perm || hasAdminPermission(item.perm));

  const patientsPerHourPreview = docForm.consultationDurationMinutes > 0
    ? Math.floor(60 / Number(docForm.consultationDurationMinutes))
    : 0;

  const syncStarterCatalog = async () => {
    if (!firestoreDb) {
      notify('Firestore is not configured.', 'error');
      return;
    }
    try {
      const now = new Date().toISOString();
      for (const dep of STARTER_DEPARTMENTS) {
        await setDoc(doc(firestoreDb, 'departments', dep.departmentId), {
          ...dep,
          branchId: 'main-branch',
          imageUrl: '',
          createdAt: now,
          updatedAt: now,
        });
      }
      for (const d of STARTER_DOCTORS) {
        await setDoc(doc(firestoreDb, 'doctors', d.doctorId), {
          ...d,
          uid: '',
          branchId: 'main-branch',
          createdAt: now,
          updatedAt: now,
        });
      }
      notify('Synced 24 Departments and 10 Doctors (Dr. Arbind Kumar, Dr. Abhirup Ghosh, Dr. Kanika Ghosh, etc.) to Firestore.', 'success');
      await loadAll();
      await refreshPublicCatalog();
    } catch (err) {
      notify(err.message || 'Failed to sync catalog.', 'error');
    }
  };

  const createDoctor = async (e) => {
    e.preventDefault();
    const deptObj = departments.find((d) => d.departmentId === docForm.departmentId);
    const deptId = docForm.departmentId || departments[0]?.departmentId || 'MN-DEP-01';
    const deptName = deptObj?.name || departments[0]?.name || 'General Medicine';
    const sessions = [
      { label: 'Morning', start: docForm.morningStart, end: docForm.morningEnd },
      { label: 'Evening', start: docForm.eveningStart, end: docForm.eveningEnd },
    ];

    try {
      await api.post('/admin/doctors', {
        name: docForm.name,
        email: docForm.email,
        password: docForm.password,
        qualification: docForm.qualification,
        specialization: docForm.specialization,
        departmentId: deptId,
        experienceYears: Number(docForm.experienceYears),
        consultationFee: Number(docForm.consultationFee),
        mobile: docForm.mobile,
        bio: docForm.bio,
        consultationDurationMinutes: Number(docForm.consultationDurationMinutes),
        availableDays: docForm.availableDays,
        sessions,
        photoInput: docForm.photoInput,
      });
    } catch (apiErr) {
      if (apiErr?.response?.status && apiErr.response.status < 500) {
        notify(getApiError(apiErr), 'error');
        return;
      }
      try {
        let photoUrl = '';
        if (docForm.photoInput.trim()) {
          const parsed = parseImgbbInput(docForm.photoInput);
          if (!parsed.valid) throw new Error(parsed.error);
          photoUrl = parsed.imageUrl;
        }
        await provisionAuthAndRoleViaFirestore({
          role: 'doctor',
          email: docForm.email,
          password: docForm.password,
          collectionName: 'doctors',
          idPrefix: 'DOC',
          profileDocBuilder: ({ entityId, uid, now }) => ({
            doctorId: entityId,
            uid,
            branchId: 'main-branch',
            name: docForm.name,
            email: docForm.email,
            mobile: docForm.mobile,
            qualification: docForm.qualification,
            specialization: docForm.specialization,
            departmentId: deptId,
            departmentName: deptName,
            experienceYears: Number(docForm.experienceYears),
            consultationFee: Number(docForm.consultationFee),
            bio: docForm.bio || '',
            consultationDurationMinutes: Number(docForm.consultationDurationMinutes),
            patientsPerHour: Math.floor(60 / Number(docForm.consultationDurationMinutes)),
            availableDays: docForm.availableDays,
            sessions,
            photoUrl,
            status: 'active',
            createdAt: now,
            updatedAt: now,
          }),
        });
      } catch (fbErr) {
        notify(fbErr.message || 'Failed to create Doctor in Firebase Authentication.', 'error');
        return;
      }
    }
    notify('Doctor account created and added to Firebase Authentication.', 'success');
    setDocForm({ ...docForm, name: '', email: '', password: '', qualification: '', specialization: '', mobile: '', bio: '', photoInput: '' });
    await loadAll();
    await refreshPublicCatalog();
  };

  const verifyPayment = async (paymentId, decision) => {
    try {
      await api.post(`/payments/${paymentId}/verify`, { decision });
      notify(`Payment ${decision}. Queue eligibility updated in real time.`, 'success');
      await loadAll();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  return (
    <DashboardShell
      title={navItems.find((n) => n.id === activeTab)?.label || 'Admin Panel'}
      roleLabel={userRecord?.isMainAdmin ? 'Main Admin' : 'Restricted Admin'}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
    >
      {loading && !dash ? (
        <CardGridSkeleton count={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadAll} />
      ) : (
        <>
          {activeTab === 'dashboard' && dash && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-mint-strong bg-mint/40 p-4">
                <div>
                  <p className="text-sm font-bold text-primary-deep">24 Hospital Departments & 10 Specialist Doctors Catalog</p>
                  <p className="text-xs text-ink-muted">
                    Sync all 24 departments (with heads, hours, services) and 10 doctors (Dr. Arbind Kumar, Dr. Abhirup Ghosh, Dr. Kanika Ghosh, etc.) to Cloud Firestore.
                  </p>
                </div>
                <button type="button" onClick={syncStarterCatalog} className="btn-primary text-xs">
                  Sync 24 Departments & 10 Doctors
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
                {[
                  { label: 'Total Patients', val: dash.stats.totalPatients },
                  { label: 'Total Doctors', val: dash.stats.totalDoctors },
                  { label: 'Receptionists', val: dash.stats.totalReceptionists },
                  { label: 'Total Appointments', val: dash.stats.totalAppointments },
                  { label: "Today's Appointments", val: dash.stats.todayAppointments },
                  { label: 'Pending Payments', val: dash.stats.pendingPayments },
                  { label: 'Total Revenue (Rs.)', val: dash.stats.totalRevenue },
                ].map((c) => (
                  <div key={c.label} className="card-surface p-4">
                    <p className="text-xs font-semibold text-ink-muted">{c.label}</p>
                    <p className="mt-2 text-2xl font-extrabold text-primary-deep">
                      <AnimatedCounter value={c.val} />
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="card-surface p-5">
                  <h2 className="mb-4 text-sm font-bold text-ink">Daily Appointments</h2>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dash.charts.dailyAppointments}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE8" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="count" fill="#358597" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="card-surface p-5">
                  <h2 className="mb-4 text-sm font-bold text-ink">Verified Revenue Trend (INR)</h2>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={dash.charts.revenueByDay}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E4EAE8" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Line type="monotone" dataKey="amount" stroke="#16A085" strokeWidth={2.5} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              <div className="card-surface p-5 text-xs text-ink-muted">
                <p className="font-bold text-ink">External Integration Status</p>
                <p className="mt-1">
                  Email (SMTP): <strong>{dash.integrations.email.configured ? 'Connected' : 'Awaiting SMTP credentials in backend/.env'}</strong> |{' '}
                  WhatsApp Cloud API: <strong>{dash.integrations.whatsapp.message}</strong>
                </p>
              </div>
            </div>
          )}

          {activeTab === 'patients' && (
            <div className="space-y-3">
              {patients.length === 0 ? (
                <EmptyState title="No patients registered yet" />
              ) : (
                patients.map((p) => (
                  <div key={p.patientId} className="card-surface flex flex-wrap justify-between gap-3 p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{p.fullName} ({p.patientId})</p>
                      <p className="text-xs text-ink-muted">Mobile: {p.mobile} | Email: {p.contactEmail || p.authEmail || '-'} | Blood: {p.bloodGroup || '-'}</p>
                    </div>
                    <span className="text-xs text-ink-muted">{p.registrationSource}</span>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'doctors' && (
            <div className="space-y-6">
              <form onSubmit={createDoctor} className="card-surface space-y-4 p-6">
                <h2 className="text-lg font-bold text-ink">Create Doctor Account & Schedule</h2>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input type="text" placeholder="Doctor Name" className="input-field" value={docForm.name} onChange={(e) => setDocForm({ ...docForm, name: e.target.value })} required />
                  <input type="email" placeholder="Official Login Email" className="input-field" value={docForm.email} onChange={(e) => setDocForm({ ...docForm, email: e.target.value })} required />
                  <input type="password" placeholder="Initial Password (min 8 chars)" className="input-field" value={docForm.password} onChange={(e) => setDocForm({ ...docForm, password: e.target.value })} required />
                  <input type="text" placeholder="Qualification (e.g., MBBS, MD)" className="input-field" value={docForm.qualification} onChange={(e) => setDocForm({ ...docForm, qualification: e.target.value })} required />
                  <input type="text" placeholder="Specialization" className="input-field" value={docForm.specialization} onChange={(e) => setDocForm({ ...docForm, specialization: e.target.value })} required />
                  <select className="input-field" value={docForm.departmentId} onChange={(e) => setDocForm({ ...docForm, departmentId: e.target.value })} required>
                    <option value="">Select Department</option>
                    {departments.map((d) => <option key={d.departmentId} value={d.departmentId}>{d.name}</option>)}
                  </select>
                  <input type="number" placeholder="Experience (Years)" className="input-field" value={docForm.experienceYears} onChange={(e) => setDocForm({ ...docForm, experienceYears: e.target.value })} required />
                  <input type="number" placeholder="Consultation Fee (INR)" className="input-field" value={docForm.consultationFee} onChange={(e) => setDocForm({ ...docForm, consultationFee: e.target.value })} required />
                  <input type="tel" placeholder="Mobile Number" className="input-field" value={docForm.mobile} onChange={(e) => setDocForm({ ...docForm, mobile: e.target.value })} required />
                </div>

                {/* Critical Consultation Duration -> Auto Slot Calculation */}
                <div className="rounded-lg border border-mint-strong bg-mint/40 p-4">
                  <label className="block text-sm font-bold text-primary-deep">
                    How many minutes do you need to examine one patient?
                  </label>
                  <div className="mt-2 flex flex-wrap items-center gap-4">
                    <input
                      type="number"
                      min={5}
                      max={60}
                      className="input-field w-36"
                      value={docForm.consultationDurationMinutes}
                      onChange={(e) => setDocForm({ ...docForm, consultationDurationMinutes: e.target.value })}
                      required
                    />
                    <span className="text-sm font-semibold text-ink">
                      Automatically Calculated Capacity: <strong>{patientsPerHourPreview} patients per hour</strong> (60 / {docForm.consultationDurationMinutes})
                    </span>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Morning Start</label>
                    <input type="time" className="input-field" value={docForm.morningStart} onChange={(e) => setDocForm({ ...docForm, morningStart: e.target.value })} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Morning End</label>
                    <input type="time" className="input-field" value={docForm.morningEnd} onChange={(e) => setDocForm({ ...docForm, morningEnd: e.target.value })} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Evening Start</label>
                    <input type="time" className="input-field" value={docForm.eveningStart} onChange={(e) => setDocForm({ ...docForm, eveningStart: e.target.value })} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Evening End</label>
                    <input type="time" className="input-field" value={docForm.eveningEnd} onChange={(e) => setDocForm({ ...docForm, eveningEnd: e.target.value })} />
                  </div>
                </div>

                <input
                  type="text"
                  placeholder="Doctor Photo: Direct HTTPS URL, IMGBB HTML Embed, or IMGBB BBCode"
                  className="input-field"
                  value={docForm.photoInput}
                  onChange={(e) => setDocForm({ ...docForm, photoInput: e.target.value })}
                />
                <textarea rows={2} placeholder="Doctor Bio" className="input-field" value={docForm.bio} onChange={(e) => setDocForm({ ...docForm, bio: e.target.value })} />
                <button type="submit" className="btn-primary text-xs">Create Doctor Account</button>
              </form>

              <div className="grid gap-4 sm:grid-cols-2">
                {doctors.map((d) => (
                  <div key={d.doctorId} className="card-surface flex items-center justify-between gap-3 p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{d.name} ({d.doctorId})</p>
                      <p className="text-xs text-ink-muted">{d.departmentName} | Fee: Rs. {d.consultationFee} | {d.consultationDurationMinutes}m ({d.patientsPerHour}/hr)</p>
                    </div>
                    <StatusBadge status={d.status} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'receptionists' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/admin/receptionists', recForm);
                  } catch (apiErr) {
                    if (apiErr?.response?.status && apiErr.response.status < 500) {
                      notify(getApiError(apiErr), 'error');
                      return;
                    }
                    try {
                      await provisionAuthAndRoleViaFirestore({
                        role: 'receptionist',
                        email: recForm.email,
                        password: recForm.password,
                        collectionName: 'receptionists',
                        idPrefix: 'REC',
                        profileDocBuilder: ({ entityId, uid, now }) => ({
                          receptionistId: entityId,
                          uid,
                          branchId: 'main-branch',
                          name: recForm.name,
                          email: recForm.email,
                          mobile: recForm.mobile,
                          shift: recForm.shift,
                          status: 'active',
                          createdAt: now,
                        }),
                      });
                    } catch (fbErr) {
                      notify(fbErr.message || 'Failed to create Receptionist in Firebase Auth.', 'error');
                      return;
                    }
                  }
                  notify('Receptionist account created in Firebase Authentication.', 'success');
                  setRecForm({ name: '', email: '', password: '', mobile: '', shift: 'Day Shift' });
                  await loadAll();
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-base font-bold text-ink">Create Receptionist Account</h2>
                <input type="text" placeholder="Full Name" className="input-field" value={recForm.name} onChange={(e) => setRecForm({ ...recForm, name: e.target.value })} required />
                <input type="email" placeholder="Email" className="input-field" value={recForm.email} onChange={(e) => setRecForm({ ...recForm, email: e.target.value })} required />
                <input type="password" placeholder="Password (min 8 chars)" className="input-field" value={recForm.password} onChange={(e) => setRecForm({ ...recForm, password: e.target.value })} required />
                <input type="tel" placeholder="Mobile" className="input-field" value={recForm.mobile} onChange={(e) => setRecForm({ ...recForm, mobile: e.target.value })} required />
                <button type="submit" className="btn-primary text-xs">Create Receptionist</button>
              </form>

              <div className="space-y-3">
                {staff.receptionists.map((r) => (
                  <div key={r.receptionistId} className="card-surface flex justify-between p-4 text-sm">
                    <div>
                      <p className="font-bold">{r.name} ({r.receptionistId})</p>
                      <p className="text-xs text-ink-muted">{r.email} | {r.mobile}</p>
                    </div>
                    <StatusBadge status={r.status} />
                  </div>
                ))}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/admin/department-staff', deptStaffForm);
                  } catch (apiErr) {
                    if (apiErr?.response?.status && apiErr.response.status < 500) {
                      notify(getApiError(apiErr), 'error');
                      return;
                    }
                    try {
                      await provisionAuthAndRoleViaFirestore({
                        role: deptStaffForm.role,
                        email: deptStaffForm.email,
                        password: deptStaffForm.password,
                        collectionName: 'staff',
                        idPrefix: 'STF',
                        profileDocBuilder: ({ entityId, uid, now }) => ({
                          staffId: entityId,
                          uid,
                          branchId: 'main-branch',
                          name: deptStaffForm.name,
                          email: deptStaffForm.email,
                          mobile: deptStaffForm.mobile,
                          role: deptStaffForm.role,
                          department: deptStaffForm.department || deptStaffForm.role.toUpperCase(),
                          status: 'active',
                          createdAt: now,
                        }),
                      });
                    } catch (fbErr) {
                      notify(fbErr.message || 'Failed to create staff account.', 'error');
                      return;
                    }
                  }
                  notify(`Created ${deptStaffForm.role} staff account in Firebase Authentication.`, 'success');
                  setDeptStaffForm({ name: '', email: '', password: '', mobile: '', role: 'lab', department: '' });
                  await loadAll();
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-base font-bold text-ink">Create Lab / Pharmacy / Billing / Nursing Staff</h2>
                <select className="input-field" value={deptStaffForm.role} onChange={(e) => setDeptStaffForm({ ...deptStaffForm, role: e.target.value })}>
                  <option value="lab">Laboratory Staff</option>
                  <option value="pharmacy">Pharmacy Staff</option>
                  <option value="billing">Billing Department Staff</option>
                  <option value="nursing">Nursing Staff</option>
                </select>
                <input type="text" placeholder="Staff Name" className="input-field" value={deptStaffForm.name} onChange={(e) => setDeptStaffForm({ ...deptStaffForm, name: e.target.value })} required />
                <input type="email" placeholder="Official Email" className="input-field" value={deptStaffForm.email} onChange={(e) => setDeptStaffForm({ ...deptStaffForm, email: e.target.value })} required />
                <input type="password" placeholder="Password (min 8 chars)" className="input-field" value={deptStaffForm.password} onChange={(e) => setDeptStaffForm({ ...deptStaffForm, password: e.target.value })} required />
                <input type="tel" placeholder="Mobile" className="input-field" value={deptStaffForm.mobile} onChange={(e) => setDeptStaffForm({ ...deptStaffForm, mobile: e.target.value })} required />
                <button type="submit" className="btn-primary text-xs">Create Department Staff</button>
              </form>

              <div className="space-y-2">
                <h3 className="text-sm font-bold text-ink">Department Staff Accounts</h3>
                {(staff.departmentStaff || []).map((st) => (
                  <div key={st.staffId} className="card-surface flex justify-between p-4 text-sm">
                    <div>
                      <p className="font-bold">{st.name} ({st.role.toUpperCase()})</p>
                      <p className="text-xs text-ink-muted">{st.email} | {st.staffId}</p>
                    </div>
                    <StatusBadge status={st.status} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'admins' && (
            <div className="grid gap-6 lg:grid-cols-2">
              {userRecord?.isMainAdmin ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await api.post('/admin/admins', adminForm);
                    } catch (apiErr) {
                      if (apiErr?.response?.status && apiErr.response.status < 500) {
                        notify(getApiError(apiErr), 'error');
                        return;
                      }
                      try {
                        await provisionAuthAndRoleViaFirestore({
                          role: 'admin',
                          email: adminForm.email,
                          password: adminForm.password,
                          collectionName: 'admins',
                          idPrefix: 'ADM',
                          extraUserFields: { isMainAdmin: false, permissions: adminForm.permissions },
                          profileDocBuilder: ({ entityId, uid, now }) => ({
                            adminId: entityId,
                            uid,
                            branchId: 'main-branch',
                            name: adminForm.name,
                            email: adminForm.email,
                            isMainAdmin: false,
                            permissions: adminForm.permissions,
                            status: 'active',
                            createdAt: now,
                          }),
                        });
                      } catch (fbErr) {
                        notify(fbErr.message || 'Failed to create Restricted Admin.', 'error');
                        return;
                      }
                    }
                    notify('Restricted Admin created in Firebase Authentication with selected access rights.', 'success');
                    setAdminForm({ name: '', email: '', password: '', permissions: ['appointments', 'payments'] });
                    await loadAll();
                  }}
                  className="card-surface space-y-3 p-5"
                >
                  <h2 className="text-base font-bold text-ink">Create Restricted Admin</h2>
                  <input type="text" placeholder="Admin Name" className="input-field" value={adminForm.name} onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })} required />
                  <input type="email" placeholder="Admin Email" className="input-field" value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} required />
                  <input type="password" placeholder="Password" className="input-field" value={adminForm.password} onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })} required />
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {ADMIN_PERMISSIONS.map((perm) => (
                      <label key={perm} className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={adminForm.permissions.includes(perm)}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...adminForm.permissions, perm]
                              : adminForm.permissions.filter((x) => x !== perm);
                            setAdminForm({ ...adminForm, permissions: next });
                          }}
                        />
                        {perm}
                      </label>
                    ))}
                  </div>
                  <button type="submit" className="btn-primary text-xs">Create Restricted Admin</button>
                </form>
              ) : null}

              <div className="space-y-3">
                {staff.admins.map((a) => (
                  <div key={a.adminId} className="card-surface p-4 text-sm">
                    <div className="flex justify-between">
                      <span className="font-bold">{a.name} ({a.isMainAdmin ? 'Main Admin' : 'Restricted Admin'})</span>
                      <StatusBadge status={a.status} />
                    </div>
                    <p className="text-xs text-ink-muted">{a.email}</p>
                    {a.isMainAdmin ? (
                      <p className="mt-1 text-xs font-semibold text-primary-deep">Full System Access (Main Admin)</p>
                    ) : (
                      <div className="mt-3 space-y-2 border-t border-line pt-2">
                        <p className="text-xs font-semibold text-ink">Access Rights (Toggle to Grant/Revoke):</p>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-3">
                          {ADMIN_PERMISSIONS.map((perm) => {
                            const has = (a.permissions || []).includes(perm);
                            return (
                              <label key={perm} className="flex cursor-pointer items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  checked={has}
                                  onChange={async (e) => {
                                    const nextPerms = e.target.checked
                                      ? [...(a.permissions || []), perm]
                                      : (a.permissions || []).filter((x) => x !== perm);
                                    try {
                                      await api.patch(`/admin/admins/${a.uid}/permissions`, { permissions: nextPerms });
                                    } catch {
                                      if (firestoreDb) {
                                        await updateDoc(doc(firestoreDb, 'users', a.uid), { permissions: nextPerms, updatedAt: new Date().toISOString() });
                                        await updateDoc(doc(firestoreDb, 'admins', a.adminId), { permissions: nextPerms, updatedAt: new Date().toISOString() });
                                      }
                                    }
                                    notify(`Updated permissions for ${a.name}.`, 'success');
                                    await loadAll();
                                  }}
                                />
                                {perm}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'departments' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/admin/departments', deptForm);
                    notify('Department added.', 'success');
                    setDeptForm({ name: '', description: '', operatingHours: '09:00 AM - 08:00 PM', contact: '', imageInput: '' });
                    await loadAll();
                    await refreshPublicCatalog();
                  } catch (err) {
                    notify(getApiError(err), 'error');
                  }
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-base font-bold text-ink">Add Department</h2>
                <input type="text" placeholder="Department Name" className="input-field" value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} required />
                <textarea rows={2} placeholder="Description" className="input-field" value={deptForm.description} onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })} required />
                <input type="text" placeholder="Operating Hours" className="input-field" value={deptForm.operatingHours} onChange={(e) => setDeptForm({ ...deptForm, operatingHours: e.target.value })} />
                <input type="text" placeholder="Image URL or IMGBB Embed Code" className="input-field" value={deptForm.imageInput} onChange={(e) => setDeptForm({ ...deptForm, imageInput: e.target.value })} />
                <button type="submit" className="btn-primary text-xs">Save Department</button>
              </form>

              <div className="space-y-2">
                {departments.map((d) => (
                  <div key={d.departmentId} className="card-surface flex justify-between p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{d.name}</p>
                      <p className="text-xs text-ink-muted">{d.description}</p>
                    </div>
                    <StatusBadge status={d.status} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'services' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.post('/admin/services', svcForm);
                    notify('Service saved.', 'success');
                    setSvcForm({ name: '', category: 'Diagnostics', description: '', price: 300, imageInput: '' });
                    await loadAll();
                    await refreshPublicCatalog();
                  } catch (err) {
                    notify(getApiError(err), 'error');
                  }
                }}
                className="card-surface space-y-3 p-5"
              >
                <h2 className="text-base font-bold text-ink">Add Hospital Service</h2>
                <input type="text" placeholder="Service Name" className="input-field" value={svcForm.name} onChange={(e) => setSvcForm({ ...svcForm, name: e.target.value })} required />
                <input type="text" placeholder="Category" className="input-field" value={svcForm.category} onChange={(e) => setSvcForm({ ...svcForm, category: e.target.value })} required />
                <input type="number" placeholder="Price (INR)" className="input-field" value={svcForm.price} onChange={(e) => setSvcForm({ ...svcForm, price: e.target.value })} required />
                <textarea rows={2} placeholder="Description" className="input-field" value={svcForm.description} onChange={(e) => setSvcForm({ ...svcForm, description: e.target.value })} required />
                <input type="text" placeholder="Image URL or IMGBB Embed Code" className="input-field" value={svcForm.imageInput} onChange={(e) => setSvcForm({ ...svcForm, imageInput: e.target.value })} />
                <button type="submit" className="btn-primary text-xs">Save Service</button>
              </form>

              <div className="space-y-2">
                {services.map((s) => (
                  <div key={s.serviceId} className="card-surface flex justify-between p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{s.name} (Rs. {s.price})</p>
                      <p className="text-xs text-ink-muted">{s.category} - {s.description}</p>
                    </div>
                    <StatusBadge status={s.status} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'appointments' && (
            <div className="space-y-3">
              {appointments.map((a) => (
                <div key={a.appointmentId} className="card-surface flex flex-wrap justify-between gap-3 p-4 text-xs">
                  <div>
                    <p className="text-sm font-bold text-ink">{a.appointmentId} - {a.patientName} ({a.patientId})</p>
                    <p className="text-ink-muted">{a.doctorName} | {a.date} {a.slotLabel} | Paid: Rs. {a.totalPaid} / Rs. {a.consultationFee}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={a.status} />
                    <StatusBadge status={a.paymentStatus} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'payments' && (
            <div className="space-y-4">
              {payments.length === 0 ? (
                <EmptyState title="No payments recorded yet" />
              ) : (
                payments.map((p) => (
                  <div key={p.paymentId} className="card-surface flex flex-wrap items-center justify-between gap-4 p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{p.paymentId} - Rs. {p.amount} ({p.stage})</p>
                      <p className="text-xs text-ink-muted">
                        Appointment: {p.appointmentId} | Method: {p.method} | UTR/Ref: <strong>{p.utrNumber}</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={p.status} />
                      {p.status === 'Pending Verification' ? (
                        <>
                          <button type="button" onClick={() => verifyPayment(p.paymentId, 'Approved')} className="btn-primary px-3 py-1.5 text-xs">
                            <Check className="h-3.5 w-3.5" /> Approve
                          </button>
                          <button type="button" onClick={() => verifyPayment(p.paymentId, 'Rejected')} className="btn-danger px-3 py-1.5 text-xs">
                            <X className="h-3.5 w-3.5" /> Reject
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'refunds' && (
            <div className="space-y-3">
              {refunds.length === 0 ? (
                <EmptyState title="No refund requests" />
              ) : (
                refunds.map((r) => (
                  <div key={r.refundId} className="card-surface flex flex-wrap items-center justify-between gap-4 p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{r.refundId} ({r.appointmentId})</p>
                      <p className="text-xs text-ink-muted">Paid: Rs. {r.originalPaid} | 90% Refund: Rs. {r.refundAmount} | Deduction: Rs. {r.deductionAmount}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={r.status} />
                      {r.status === 'Pending Admin Processing' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.post(`/admin/refunds/${r.refundId}/process`, { status: 'Processed' });
                            notify('Refund marked processed.', 'success');
                            await loadAll();
                          }}
                          className="btn-primary px-3 py-1.5 text-xs"
                        >
                          Mark Processed
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'schedules' && (
            <div className="space-y-3">
              {leaves.length === 0 ? (
                <EmptyState title="No doctor leave requests" />
              ) : (
                leaves.map((lv) => (
                  <div key={lv.leaveId} className="card-surface flex flex-wrap items-center justify-between gap-4 p-4 text-sm">
                    <div>
                      <p className="font-bold text-ink">{lv.doctorName} - {lv.subject}</p>
                      <p className="text-xs text-ink-muted">{lv.leaveDate} ({lv.startTime} - {lv.endTime}) | {lv.reason}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={lv.status} />
                      {lv.status === 'Pending' ? (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.post(`/admin/leaves/${lv.leaveId}/review`, { status: 'Approved' });
                              notify('Leave approved and affected slots closed.', 'success');
                              await loadAll();
                            }}
                            className="btn-primary px-3 py-1.5 text-xs"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.post(`/admin/leaves/${lv.leaveId}/review`, { status: 'Rejected' });
                              notify('Leave rejected.', 'info');
                              await loadAll();
                            }}
                            className="btn-danger px-3 py-1.5 text-xs"
                          >
                            Reject
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'operations' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api.post('/admin/beds', bedForm);
                  notify('Bed added.', 'success');
                  setBedForm({ wardName: 'General Ward', bedNumber: '' });
                  await loadAll();
                }}
                className="card-surface space-y-3 p-5"
              >
                <h3 className="text-base font-bold text-ink">Bed Management ({ops.beds.length} Beds)</h3>
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" placeholder="Ward Name" className="input-field" value={bedForm.wardName} onChange={(e) => setBedForm({ ...bedForm, wardName: e.target.value })} required />
                  <input type="text" placeholder="Bed Number" className="input-field" value={bedForm.bedNumber} onChange={(e) => setBedForm({ ...bedForm, bedNumber: e.target.value })} required />
                </div>
                <button type="submit" className="btn-primary text-xs">Add Bed</button>
                <div className="space-y-1.5 text-xs">
                  {ops.beds.map((b) => (
                    <div key={b.bedId} className="flex justify-between rounded bg-canvas p-2">
                      <span>{b.wardName} - Bed {b.bedNumber}</span>
                      <StatusBadge status={b.status} />
                    </div>
                  ))}
                </div>
              </form>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api.post('/admin/lab-services', labForm);
                  notify('Lab service added.', 'success');
                  setLabForm({ name: '', category: 'Pathology', price: 450, turnaroundTime: '24 hours' });
                  await loadAll();
                }}
                className="card-surface space-y-3 p-5"
              >
                <h3 className="flex items-center gap-2 text-base font-bold text-ink">
                  <FlaskConical className="h-4 w-4 text-primary-deep" /> Laboratory Services
                </h3>
                <input type="text" placeholder="Lab Test Name" className="input-field" value={labForm.name} onChange={(e) => setLabForm({ ...labForm, name: e.target.value })} required />
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" placeholder="Price (INR)" className="input-field" value={labForm.price} onChange={(e) => setLabForm({ ...labForm, price: e.target.value })} required />
                  <input type="text" placeholder="Turnaround (24h)" className="input-field" value={labForm.turnaroundTime} onChange={(e) => setLabForm({ ...labForm, turnaroundTime: e.target.value })} />
                </div>
                <button type="submit" className="btn-primary text-xs">Add Lab Service</button>
              </form>

              <div className="card-surface space-y-2 p-5 lg:col-span-2">
                <h3 className="flex items-center gap-2 text-base font-bold text-ink">
                  <MessageSquareWarning className="h-4 w-4 text-primary-deep" /> Patient Complaints & Doctor Messages
                </h3>
                {ops.complaints.map((c) => (
                  <div key={c.complaintId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas p-3 text-xs">
                    <div>
                      <p className="font-bold">{c.complaintId} ({c.category})</p>
                      <p className="text-ink-muted">{c.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.patch(`/admin/complaints/${c.complaintId}`, { status: 'Resolved', adminNotes: 'Resolved by Admin' });
                        notify('Complaint marked resolved.', 'success');
                        await loadAll();
                      }}
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      Mark Resolved ({c.status})
                    </button>
                  </div>
                ))}
                {ops.messages.map((m) => (
                  <div key={m.messageId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-mint/30 p-3 text-xs">
                    <div>
                      <p className="font-bold">Dr. {m.senderName}: {m.subject}</p>
                      <p className="text-ink-muted">{m.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.post(`/admin/messages/${m.messageId}/reply`, { reply: 'Reviewed by Admin desk.', status: 'Replied' });
                        notify('Replied to Doctor message.', 'success');
                        await loadAll();
                      }}
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      Reply ({m.status})
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'media' && <ImgbbMediaManager />}
          {activeTab === 'reports' && <AdminReportsView />}
          {activeTab === 'audit' && <AdminAuditView />}
          {activeTab === 'backups' && <AdminBackupsView />}
          {activeTab === 'settings' && <AdminSettingsView />}
        </>
      )}
    </DashboardShell>
  );
}
