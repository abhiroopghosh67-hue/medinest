import express from 'express';
import archiver from 'archiver';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { getAuthAdmin, getDb } from '../config/firebaseAdmin.js';
import { requireAuth, requireRole, requireAdminPermission } from '../middleware/auth.js';
import { createDoctorSchema } from '../validators/schemas.js';
import { sanitizePayload, parseImgbbOrImageUrl, generateRecordId } from '../utils/sanitize.js';
import { calculatePatientsPerHour } from '../utils/slotEngine.js';
import { writeAuditLog, createNotification } from '../services/auditService.js';
import { getEmailStatus, getWhatsAppStatus } from '../services/integrationService.js';

const router = express.Router();

router.use(requireAuth, requireRole('admin'));

// 1. Admin Dashboard & Live Recharts Aggregates
router.get('/dashboard', async (req, res, next) => {
  try {
    const db = getDb();
    const today = new Date().toISOString().slice(0, 10);

    const [patSnap, docSnap, recSnap, aptSnap, paySnap, refSnap, cmpSnap, actSnap] = await Promise.all([
      db.collection('patients').get(),
      db.collection('doctors').get(),
      db.collection('receptionists').get(),
      db.collection('appointments').get(),
      db.collection('payments').get(),
      db.collection('refunds').get(),
      db.collection('complaints').get(),
      db.collection('receptionistActivity').get(),
    ]);

    const patients = patSnap.docs.map((d) => d.data());
    const doctors = docSnap.docs.map((d) => d.data());
    const receptionists = recSnap.docs.map((d) => d.data());
    const appointments = aptSnap.docs.map((d) => d.data());
    const payments = paySnap.docs.map((d) => d.data());
    const refunds = refSnap.docs.map((d) => d.data());
    const complaints = cmpSnap.docs.map((d) => d.data());
    const activities = actSnap.docs.map((d) => d.data());

    const verifiedPayments = payments.filter((p) => p.status === 'Approved');
    const pendingPayments = payments.filter((p) => p.status === 'Pending Verification');
    const totalRevenue = verifiedPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

    // Chart aggregations from real database records
    const dailyRegMap = {};
    patients.forEach((p) => {
      const day = (p.createdAt || '').slice(0, 10);
      if (day) dailyRegMap[day] = (dailyRegMap[day] || 0) + 1;
    });

    const dailyAptMap = {};
    const doctorAptMap = {};
    const deptAptMap = {};
    appointments.forEach((a) => {
      if (a.date) dailyAptMap[a.date] = (dailyAptMap[a.date] || 0) + 1;
      const dName = a.doctorName || a.doctorId || 'Doctor';
      doctorAptMap[dName] = (doctorAptMap[dName] || 0) + 1;
      const dept = a.departmentName || a.departmentId || 'General';
      deptAptMap[dept] = (deptAptMap[dept] || 0) + 1;
    });

    const revenueMap = {};
    verifiedPayments.forEach((p) => {
      const day = (p.createdAt || '').slice(0, 10);
      if (day) revenueMap[day] = (revenueMap[day] || 0) + Number(p.amount || 0);
    });

    const recMap = {};
    activities.forEach((a) => {
      const key = a.receptionistName || a.receptionistId || 'Receptionist';
      recMap[key] = (recMap[key] || 0) + 1;
    });

    return res.json({
      stats: {
        totalPatients: patients.length,
        totalDoctors: doctors.length,
        totalReceptionists: receptionists.length,
        totalAppointments: appointments.length,
        todayAppointments: appointments.filter((a) => a.date === today).length,
        pendingAppointments: appointments.filter((a) =>
          ['Slot Reserved', 'Pending Payment', 'Pending Verification', 'Pending Approval'].includes(a.status)
        ).length,
        confirmedAppointments: appointments.filter((a) =>
          ['Confirmed', 'Checked In', 'Waiting', 'Called', 'In Consultation'].includes(a.status)
        ).length,
        completedAppointments: appointments.filter((a) => a.status === 'Completed').length,
        cancelledAppointments: appointments.filter((a) => a.status === 'Cancelled').length,
        totalRevenue,
        pendingPayments: pendingPayments.length,
        verifiedPayments: verifiedPayments.length,
        pendingRefunds: refunds.filter((r) => r.status === 'Pending Admin Processing').length,
        pendingComplaints: complaints.filter((c) => !['Resolved', 'Closed'].includes(c.status)).length,
      },
      charts: {
        dailyRegistrations: Object.entries(dailyRegMap)
          .sort(([a], [b]) => a.localeCompare(b))
          .slice(-14)
          .map(([date, count]) => ({ date, count })),
        dailyAppointments: Object.entries(dailyAptMap)
          .sort(([a], [b]) => a.localeCompare(b))
          .slice(-14)
          .map(([date, count]) => ({ date, count })),
        doctorWiseAppointments: Object.entries(doctorAptMap).map(([name, count]) => ({ name, count })),
        departmentWisePatients: Object.entries(deptAptMap).map(([name, count]) => ({ name, count })),
        revenueByDay: Object.entries(revenueMap)
          .sort(([a], [b]) => a.localeCompare(b))
          .slice(-14)
          .map(([date, amount]) => ({ date, amount })),
        receptionistActivity: Object.entries(recMap).map(([name, count]) => ({ name, count })),
      },
      integrations: {
        email: getEmailStatus(),
        whatsapp: getWhatsAppStatus(),
      },
    });
  } catch (err) {
    return next(err);
  }
});

// 2. Patient Management (Full Authorized Admin Visibility)
router.get('/patients', requireAdminPermission('patients'), async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const db = getDb();
    const snap = await db.collection('patients').get();
    const patients = snap.docs
      .map((d) => d.data())
      .filter((p) => {
        if (!q) return true;
        return (
          (p.patientId || '').toLowerCase().includes(q) ||
          (p.fullName || '').toLowerCase().includes(q) ||
          (p.mobile || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return res.json({ patients });
  } catch (err) {
    return next(err);
  }
});

router.get('/patients/:patientId/full', requireAdminPermission('patients'), async (req, res, next) => {
  try {
    const { patientId } = req.params;
    const db = getDb();
    const [patSnap, aptSnap, rxSnap, recSnap, invSnap, paySnap] = await Promise.all([
      db.collection('patients').doc(patientId).get(),
      db.collection('appointments').where('patientId', '==', patientId).get(),
      db.collection('prescriptions').where('patientId', '==', patientId).get(),
      db.collection('medicalRecords').where('patientId', '==', patientId).get(),
      db.collection('invoices').where('patientId', '==', patientId).get(),
      db.collection('payments').where('patientId', '==', patientId).get(),
    ]);
    if (!patSnap.exists) return res.status(404).json({ error: 'Patient not found.' });
    return res.json({
      patient: patSnap.data(),
      appointments: aptSnap.docs.map((d) => d.data()),
      prescriptions: rxSnap.docs.map((d) => d.data()),
      medicalRecords: recSnap.docs.map((d) => d.data()),
      invoices: invSnap.docs.map((d) => d.data()),
      payments: paySnap.docs.map((d) => d.data()),
    });
  } catch (err) {
    return next(err);
  }
});

// 3. Doctor Management + Automatic Slot Configuration
router.get('/doctors', requireAdminPermission('doctors'), async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('doctors').get();
    return res.json({ doctors: snap.docs.map((d) => d.data()) });
  } catch (err) {
    return next(err);
  }
});

router.post('/doctors', requireAdminPermission('doctors'), async (req, res, next) => {
  try {
    const clean = sanitizePayload({ ...req.body, photoInput: undefined });
    const data = createDoctorSchema.parse({
      ...clean,
      photoInput: String(req.body?.photoInput || ''),
    });

    let photoUrl = '';
    let photoSourceType = '';
    if (data.photoInput) {
      const parsedImg = parseImgbbOrImageUrl(data.photoInput);
      photoUrl = parsedImg.imageUrl;
      photoSourceType = parsedImg.sourceType;
    }

    const authAdmin = getAuthAdmin();
    const db = getDb();

    const deptSnap = await db.collection('departments').doc(data.departmentId).get();
    const departmentName = deptSnap.exists ? deptSnap.data().name : data.departmentId;

    const userRecord = await authAdmin.createUser({
      email: data.email,
      password: data.password,
      displayName: data.name,
    });

    const doctorId = generateRecordId('DOC');
    const now = new Date().toISOString();
    const patientsPerHour = calculatePatientsPerHour(data.consultationDurationMinutes);

    const doctorDoc = {
      doctorId,
      uid: userRecord.uid,
      branchId: 'main-branch',
      name: data.name,
      email: data.email,
      mobile: data.mobile,
      qualification: data.qualification,
      specialization: data.specialization,
      departmentId: data.departmentId,
      departmentName,
      experienceYears: data.experienceYears,
      consultationFee: data.consultationFee,
      bio: data.bio || '',
      consultationDurationMinutes: data.consultationDurationMinutes,
      patientsPerHour,
      availableDays: data.availableDays,
      sessions: data.sessions,
      photoUrl,
      photoSourceType,
      status: data.status,
      createdAt: now,
      updatedAt: now,
      createdBy: req.user.uid,
    };

    const userDoc = {
      uid: userRecord.uid,
      email: data.email,
      role: 'doctor',
      doctorId,
      status: data.status,
      preferredLanguage: 'en',
      branchId: 'main-branch',
      createdAt: now,
      updatedAt: now,
    };

    await db.runTransaction(async (tx) => {
      tx.set(db.collection('doctors').doc(doctorId), doctorDoc);
      tx.set(db.collection('users').doc(userRecord.uid), userDoc);
    });

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'admin',
      action: 'DOCTOR_PROFILE_CREATED',
      recordType: 'doctor',
      recordId: doctorId,
      newValue: {
        name: data.name,
        consultationDurationMinutes: data.consultationDurationMinutes,
        patientsPerHour,
        consultationFee: data.consultationFee,
      },
    });

    return res.status(201).json({ doctor: doctorDoc });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: err.errors?.[0]?.message || 'Invalid doctor input.' });
    }
    return next(err);
  }
});

router.put('/doctors/:doctorId', requireAdminPermission('doctors'), async (req, res, next) => {
  try {
    const { doctorId } = req.params;
    const db = getDb();
    const ref = db.collection('doctors').doc(doctorId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Doctor not found.' });
    const prev = snap.data();

    const updates = sanitizePayload({ ...req.body, photoInput: undefined });
    if (req.body?.photoInput) {
      const parsedImg = parseImgbbOrImageUrl(String(req.body.photoInput));
      updates.photoUrl = parsedImg.imageUrl;
      updates.photoSourceType = parsedImg.sourceType;
    }
    if (updates.consultationDurationMinutes) {
      updates.consultationDurationMinutes = Number(updates.consultationDurationMinutes);
      updates.patientsPerHour = calculatePatientsPerHour(updates.consultationDurationMinutes);
    }
    if (updates.departmentId) {
      const deptSnap = await db.collection('departments').doc(updates.departmentId).get();
      updates.departmentName = deptSnap.exists ? deptSnap.data().name : updates.departmentId;
    }
    updates.updatedAt = new Date().toISOString();

    await ref.update(updates);
    if (updates.status && prev.uid) {
      await db.collection('users').doc(prev.uid).update({ status: updates.status, updatedAt: updates.updatedAt });
    }

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'admin',
      action: 'DOCTOR_PROFILE_UPDATED',
      recordType: 'doctor',
      recordId: doctorId,
      previousValue: {
        consultationFee: prev.consultationFee,
        consultationDurationMinutes: prev.consultationDurationMinutes,
      },
      newValue: {
        consultationFee: updates.consultationFee ?? prev.consultationFee,
        consultationDurationMinutes: updates.consultationDurationMinutes ?? prev.consultationDurationMinutes,
      },
    });

    return res.json({ doctor: (await ref.get()).data() });
  } catch (err) {
    return next(err);
  }
});

// 4. Staff Management (Receptionists, Lab, Pharmacy, Billing, Nursing & Restricted Admins)
router.get('/staff', requireAdminPermission('admins'), async (req, res, next) => {
  try {
    const db = getDb();
    const [recSnap, admSnap, staffSnap] = await Promise.all([
      db.collection('receptionists').get(),
      db.collection('admins').get(),
      db.collection('staff').get(),
    ]);
    return res.json({
      receptionists: recSnap.docs.map((d) => d.data()),
      admins: admSnap.docs.map((d) => d.data()),
      departmentStaff: staffSnap.docs.map((d) => d.data()),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/department-staff', requireAdminPermission('admins'), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(120),
      email: z.string().email(),
      password: z.string().min(8).max(72),
      mobile: z.string().min(8).max(20),
      role: z.enum(['lab', 'pharmacy', 'billing', 'nursing']),
      department: z.string().max(80).optional().default(''),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const authAdmin = getAuthAdmin();
    const db = getDb();

    const userRecord = await authAdmin.createUser({
      email: data.email,
      password: data.password,
      displayName: data.name,
    });

    const staffId = generateRecordId('STF');
    const now = new Date().toISOString();
    const staffDoc = {
      staffId,
      uid: userRecord.uid,
      branchId: 'main-branch',
      name: data.name,
      email: data.email,
      mobile: data.mobile,
      role: data.role,
      department: data.department || data.role.toUpperCase(),
      status: 'active',
      createdAt: now,
      createdBy: req.user.uid,
    };

    await db.runTransaction(async (tx) => {
      tx.set(db.collection('staff').doc(staffId), staffDoc);
      tx.set(db.collection('users').doc(userRecord.uid), {
        uid: userRecord.uid,
        email: data.email,
        role: data.role,
        staffId,
        status: 'active',
        preferredLanguage: 'en',
        branchId: 'main-branch',
        createdAt: now,
        updatedAt: now,
      });
    });

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'admin',
      action: 'DEPARTMENT_STAFF_CREATED',
      recordType: 'staff',
      recordId: staffId,
      newValue: { email: data.email, role: data.role },
    });

    return res.status(201).json({ staff: staffDoc });
  } catch (err) {
    return next(err);
  }
});

router.post('/receptionists', requireAdminPermission('receptionists'), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(120),
      email: z.string().email(),
      password: z.string().min(8).max(72),
      mobile: z.string().min(8).max(20),
      shift: z.string().max(60).optional().default('Day Shift'),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const authAdmin = getAuthAdmin();
    const db = getDb();

    const userRecord = await authAdmin.createUser({
      email: data.email,
      password: data.password,
      displayName: data.name,
    });

    const receptionistId = generateRecordId('REC');
    const now = new Date().toISOString();
    const recDoc = {
      receptionistId,
      uid: userRecord.uid,
      branchId: 'main-branch',
      name: data.name,
      email: data.email,
      mobile: data.mobile,
      shift: data.shift,
      status: 'active',
      createdAt: now,
      createdBy: req.user.uid,
    };

    await db.runTransaction(async (tx) => {
      tx.set(db.collection('receptionists').doc(receptionistId), recDoc);
      tx.set(db.collection('users').doc(userRecord.uid), {
        uid: userRecord.uid,
        email: data.email,
        role: 'receptionist',
        receptionistId,
        status: 'active',
        preferredLanguage: 'en',
        branchId: 'main-branch',
        createdAt: now,
        updatedAt: now,
      });
    });

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'admin',
      action: 'RECEPTIONIST_ACCOUNT_CREATED',
      recordType: 'receptionist',
      recordId: receptionistId,
      newValue: { email: data.email, name: data.name },
    });

    return res.status(201).json({ receptionist: recDoc });
  } catch (err) {
    return next(err);
  }
});

router.post('/admins', async (req, res, next) => {
  try {
    if (!req.user.isMainAdmin) {
      return res.status(403).json({ error: 'Only the Main Admin can create additional Admin accounts.' });
    }
    const schema = z.object({
      name: z.string().min(2).max(120),
      email: z.string().email(),
      password: z.string().min(8).max(72),
      permissions: z.array(z.string()).min(1),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const authAdmin = getAuthAdmin();
    const db = getDb();

    const userRecord = await authAdmin.createUser({
      email: data.email,
      password: data.password,
      displayName: data.name,
    });
    const adminId = generateRecordId('ADM');
    const now = new Date().toISOString();

    const adminDoc = {
      adminId,
      uid: userRecord.uid,
      branchId: 'main-branch',
      name: data.name,
      email: data.email,
      isMainAdmin: false,
      permissions: data.permissions,
      status: 'active',
      createdAt: now,
      createdBy: req.user.uid,
    };

    await db.runTransaction(async (tx) => {
      tx.set(db.collection('admins').doc(adminId), adminDoc);
      tx.set(db.collection('users').doc(userRecord.uid), {
        uid: userRecord.uid,
        email: data.email,
        role: 'admin',
        adminId,
        isMainAdmin: false,
        permissions: data.permissions,
        status: 'active',
        preferredLanguage: 'en',
        branchId: 'main-branch',
        createdAt: now,
        updatedAt: now,
      });
    });

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'admin',
      action: 'RESTRICTED_ADMIN_CREATED',
      recordType: 'admin',
      recordId: adminId,
      newValue: { email: data.email, permissions: data.permissions },
    });

    return res.status(201).json({ admin: adminDoc });
  } catch (err) {
    return next(err);
  }
});

router.patch('/admins/:uid/permissions', async (req, res, next) => {
  try {
    if (!req.user.isMainAdmin) {
      return res.status(403).json({ error: 'Only Main Admin can modify Admin permissions.' });
    }
    const schema = z.object({ permissions: z.array(z.string()), status: z.enum(['active', 'inactive']).optional() });
    const data = schema.parse(req.body);
    const db = getDb();
    const userRef = db.collection('users').doc(req.params.uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists || userSnap.data().role !== 'admin') {
      return res.status(404).json({ error: 'Admin user not found.' });
    }
    if (userSnap.data().isMainAdmin) {
      return res.status(400).json({ error: 'Main Admin permissions cannot be restricted.' });
    }

    const now = new Date().toISOString();
    await userRef.update({
      permissions: data.permissions,
      ...(data.status ? { status: data.status } : {}),
      updatedAt: now,
    });
    if (userSnap.data().adminId) {
      await db.collection('admins').doc(userSnap.data().adminId).update({
        permissions: data.permissions,
        ...(data.status ? { status: data.status } : {}),
        updatedAt: now,
      });
    }

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'admin',
      action: 'ADMIN_PERMISSIONS_UPDATED',
      recordType: 'admin',
      recordId: req.params.uid,
      newValue: data,
    });

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// 5. Departments & Services CRUD
router.get('/departments', async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('departments').get();
    return res.json({ departments: snap.docs.map((d) => d.data()) });
  } catch (err) {
    return next(err);
  }
});

router.post('/departments', requireAdminPermission('departments'), async (req, res, next) => {
  try {
    const clean = sanitizePayload({ ...req.body, imageInput: undefined });
    const schema = z.object({
      name: z.string().min(2).max(120),
      description: z.string().min(3).max(1000),
      operatingHours: z.string().max(120).optional().default('09:00 AM - 08:00 PM'),
      contact: z.string().max(60).optional().default(''),
      status: z.enum(['active', 'inactive']).optional().default('active'),
    });
    const data = schema.parse(clean);
    let imageUrl = '';
    if (req.body?.imageInput) {
      imageUrl = parseImgbbOrImageUrl(String(req.body.imageInput)).imageUrl;
    }

    const db = getDb();
    const departmentId = generateRecordId('DEP');
    const now = new Date().toISOString();
    const doc = { departmentId, branchId: 'main-branch', ...data, imageUrl, createdAt: now, updatedAt: now };
    await db.collection('departments').doc(departmentId).set(doc);
    return res.status(201).json({ department: doc });
  } catch (err) {
    return next(err);
  }
});

router.put('/departments/:departmentId', requireAdminPermission('departments'), async (req, res, next) => {
  try {
    const db = getDb();
    const ref = db.collection('departments').doc(req.params.departmentId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Department not found.' });
    const updates = sanitizePayload({ ...req.body, imageInput: undefined });
    if (req.body?.imageInput) {
      updates.imageUrl = parseImgbbOrImageUrl(String(req.body.imageInput)).imageUrl;
    }
    updates.updatedAt = new Date().toISOString();
    await ref.update(updates);
    return res.json({ department: (await ref.get()).data() });
  } catch (err) {
    return next(err);
  }
});

router.get('/services', async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('services').get();
    return res.json({ services: snap.docs.map((d) => d.data()) });
  } catch (err) {
    return next(err);
  }
});

router.post('/services', requireAdminPermission('services'), async (req, res, next) => {
  try {
    const clean = sanitizePayload({ ...req.body, imageInput: undefined });
    const schema = z.object({
      name: z.string().min(2).max(120),
      category: z.string().min(2).max(80),
      description: z.string().min(3).max(1000),
      price: z.coerce.number().min(0),
      available: z.boolean().optional().default(true),
      status: z.enum(['active', 'inactive']).optional().default('active'),
    });
    const data = schema.parse(clean);
    let imageUrl = '';
    if (req.body?.imageInput) {
      imageUrl = parseImgbbOrImageUrl(String(req.body.imageInput)).imageUrl;
    }
    const db = getDb();
    const serviceId = generateRecordId('SVC');
    const now = new Date().toISOString();
    const doc = { serviceId, branchId: 'main-branch', ...data, imageUrl, createdAt: now, updatedAt: now };
    await db.collection('services').doc(serviceId).set(doc);
    return res.status(201).json({ service: doc });
  } catch (err) {
    return next(err);
  }
});

// 6. Appointments, Payments, Refunds, Leaves
router.get('/appointments', requireAdminPermission('appointments'), async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('appointments').get();
    return res.json({
      appointments: snap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/payments', requireAdminPermission('payments'), async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('payments').get();
    return res.json({
      payments: snap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/refunds', requireAdminPermission('payments'), async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('refunds').get();
    return res.json({
      refunds: snap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/refunds/:refundId/process', requireAdminPermission('payments'), async (req, res, next) => {
  try {
    const { refundId } = req.params;
    const db = getDb();
    const ref = db.collection('refunds').doc(refundId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Refund record not found.' });
    const refund = snap.data();

    const status = req.body?.status === 'Rejected' ? 'Rejected' : 'Processed';
    const refundMethod = sanitizePayload(req.body?.refundMethod || 'UPI Transfer');
    const now = new Date().toISOString();

    await ref.update({
      status,
      refundMethod,
      approvedBy: req.user.uid,
      processedDate: now,
      updatedAt: now,
    });

    if (refund.patientUid) {
      await createNotification({
        userUid: refund.patientUid,
        role: 'patient',
        type: 'Refund Update',
        title: `Refund ${status}`,
        message: `Refund ${refundId} (Rs. ${refund.refundAmount}) status updated to ${status}.`,
        relatedId: refundId,
      });
    }

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'admin',
      action: 'REFUND_PROCESSED',
      recordType: 'refund',
      recordId: refundId,
      newValue: { status, refundMethod },
    });

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/leaves', requireAdminPermission('schedules'), async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('leaveRequests').get();
    return res.json({
      leaves: snap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/leaves/:leaveId/review', requireAdminPermission('schedules'), async (req, res, next) => {
  try {
    const { leaveId } = req.params;
    const status = req.body?.status === 'Approved' ? 'Approved' : 'Rejected';
    const db = getDb();
    const ref = db.collection('leaveRequests').doc(leaveId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Leave request not found.' });
    const leave = snap.data();

    const now = new Date().toISOString();
    await ref.update({ status, reviewedBy: req.user.uid, reviewedAt: now, updatedAt: now });

    if (leave.doctorUid) {
      await createNotification({
        userUid: leave.doctorUid,
        role: 'doctor',
        type: 'Doctor Leave Update',
        title: `Leave Request ${status}`,
        message: `Your leave request for ${leave.leaveDate} (${leave.startTime} - ${leave.endTime}) has been ${status}.`,
        relatedId: leaveId,
      });
    }

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'admin',
      action: `DOCTOR_LEAVE_${status.toUpperCase()}`,
      recordType: 'leaveRequest',
      recordId: leaveId,
      newValue: { status, doctorId: leave.doctorId, leaveDate: leave.leaveDate },
    });

    return res.json({ ok: true, status });
  } catch (err) {
    return next(err);
  }
});

// 7. Hospital & Website Settings + Maintenance Mode
router.put('/settings/hospital', requireAdminPermission('settings'), async (req, res, next) => {
  try {
    const clean = sanitizePayload(req.body);
    const db = getDb();
    const now = new Date().toISOString();
    await db
      .collection('hospitalSettings')
      .doc('main')
      .set({ ...clean, updatedAt: now, updatedBy: req.user.uid }, { merge: true });

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'admin',
      action: 'HOSPITAL_SETTINGS_UPDATED',
      recordType: 'hospitalSettings',
      recordId: 'main',
    });

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.put('/settings/website', requireAdminPermission('website'), async (req, res, next) => {
  try {
    const clean = sanitizePayload({ ...req.body, heroImageInput: undefined });
    if (req.body?.heroImageInput) {
      clean.heroImageUrl = parseImgbbOrImageUrl(String(req.body.heroImageInput)).imageUrl;
    }
    const db = getDb();
    const now = new Date().toISOString();
    await db
      .collection('websiteSettings')
      .doc('main')
      .set({ ...clean, updatedAt: now, updatedBy: req.user.uid }, { merge: true });

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'admin',
      action: 'WEBSITE_SETTINGS_UPDATED',
      recordType: 'websiteSettings',
      recordId: 'main',
      newValue: { maintenanceMode: clean.maintenanceMode },
    });

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// 8. Beds, Lab Services, Complaints, Messages, Audit Logs
router.get('/operations', async (req, res, next) => {
  try {
    const db = getDb();
    const [bedsSnap, admSnap, labSvcSnap, labRepSnap, cmpSnap, msgSnap] = await Promise.all([
      db.collection('beds').get(),
      db.collection('admissions').get(),
      db.collection('labServices').get(),
      db.collection('labReports').get(),
      db.collection('complaints').get(),
      db.collection('adminMessages').get(),
    ]);
    return res.json({
      beds: bedsSnap.docs.map((d) => d.data()),
      admissions: admSnap.docs.map((d) => d.data()),
      labServices: labSvcSnap.docs.map((d) => d.data()),
      labReports: labRepSnap.docs.map((d) => d.data()),
      complaints: cmpSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      messages: msgSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/beds', requireAdminPermission('beds'), async (req, res, next) => {
  try {
    const clean = sanitizePayload(req.body);
    const db = getDb();
    const bedId = generateRecordId('BED');
    const doc = {
      bedId,
      wardName: clean.wardName || 'General Ward',
      bedNumber: clean.bedNumber || bedId.slice(-4),
      status: 'Available',
      currentAdmissionId: '',
      createdAt: new Date().toISOString(),
    };
    await db.collection('beds').doc(bedId).set(doc);
    return res.status(201).json({ bed: doc });
  } catch (err) {
    return next(err);
  }
});

router.post('/admissions/:admissionId/discharge', requireAdminPermission('admissions'), async (req, res, next) => {
  try {
    const { admissionId } = req.params;
    const summary = sanitizePayload(req.body?.summary || 'Discharged after clinical review');
    const db = getDb();
    const admRef = db.collection('admissions').doc(admissionId);
    const admSnap = await admRef.get();
    if (!admSnap.exists) return res.status(404).json({ error: 'Admission not found.' });
    const adm = admSnap.data();

    const dischargeId = generateRecordId('DSC');
    const now = new Date().toISOString();

    await db.runTransaction(async (tx) => {
      tx.update(admRef, { status: 'Discharged', dischargedAt: now });
      if (adm.bedId) {
        tx.update(db.collection('beds').doc(adm.bedId), {
          status: 'Available',
          currentAdmissionId: '',
          updatedAt: now,
        });
      }
      tx.set(db.collection('discharges').doc(dischargeId), {
        dischargeId,
        admissionId,
        patientId: adm.patientId,
        summary,
        dischargedAt: now,
        dischargedBy: req.user.uid,
      });
    });

    return res.json({ ok: true, dischargeId });
  } catch (err) {
    return next(err);
  }
});

router.post('/lab-services', requireAdminPermission('lab'), async (req, res, next) => {
  try {
    const clean = sanitizePayload(req.body);
    const db = getDb();
    const labServiceId = generateRecordId('LAB');
    const doc = {
      labServiceId,
      name: clean.name,
      category: clean.category || 'Diagnostics',
      price: Number(clean.price || 0),
      turnaroundTime: clean.turnaroundTime || '24 hours',
      enabled: true,
      createdAt: new Date().toISOString(),
    };
    await db.collection('labServices').doc(labServiceId).set(doc);
    return res.status(201).json({ labService: doc });
  } catch (err) {
    return next(err);
  }
});

router.patch('/complaints/:complaintId', async (req, res, next) => {
  try {
    const { complaintId } = req.params;
    const clean = sanitizePayload(req.body);
    const db = getDb();
    const ref = db.collection('complaints').doc(complaintId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Complaint not found.' });
    await ref.update({
      status: clean.status || 'Under Review',
      adminNotes: clean.adminNotes || '',
      updatedAt: new Date().toISOString(),
    });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.post('/messages/:messageId/reply', async (req, res, next) => {
  try {
    const { messageId } = req.params;
    const reply = sanitizePayload(req.body?.reply || '');
    const status = sanitizePayload(req.body?.status || 'Replied');
    const db = getDb();
    await db.collection('adminMessages').doc(messageId).update({
      reply,
      status,
      repliedBy: req.user.uid,
      updatedAt: new Date().toISOString(),
    });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/audit-logs', requireAdminPermission('auditLogs'), async (req, res, next) => {
  try {
    const db = getDb();
    const [auditSnap, recActSnap] = await Promise.all([
      db.collection('auditLogs').get(),
      db.collection('receptionistActivity').get(),
    ]);
    return res.json({
      auditLogs: auditSnap.docs.map((d) => d.data()).sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || '')).slice(0, 200),
      receptionistActivity: recActSnap.docs
        .map((d) => d.data())
        .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))
        .slice(0, 200),
    });
  } catch (err) {
    return next(err);
  }
});

// 9. Reports & Excel Export + ZIP/JSON Database Backup (Kept Strictly Separate)
router.get('/reports/data', requireAdminPermission('reports'), async (req, res, next) => {
  try {
    const db = getDb();
    const startDate = String(req.query.startDate || '');
    const endDate = String(req.query.endDate || '');
    const inRange = (isoStr) => {
      const d = (isoStr || '').slice(0, 10);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    };

    const [patSnap, aptSnap, paySnap, refSnap, rxSnap, recActSnap] = await Promise.all([
      db.collection('patients').get(),
      db.collection('appointments').get(),
      db.collection('payments').get(),
      db.collection('refunds').get(),
      db.collection('prescriptions').get(),
      db.collection('receptionistActivity').get(),
    ]);

    const patients = patSnap.docs.map((d) => d.data()).filter((p) => inRange(p.createdAt));
    const appointments = aptSnap.docs.map((d) => d.data()).filter((a) => inRange(a.date || a.createdAt));
    const payments = paySnap.docs.map((d) => d.data()).filter((p) => inRange(p.createdAt));
    const refunds = refSnap.docs.map((d) => d.data()).filter((r) => inRange(r.createdAt));
    const prescriptions = rxSnap.docs.map((d) => d.data()).filter((rx) => inRange(rx.createdAt));
    const receptionistActivity = recActSnap.docs.map((d) => d.data()).filter((a) => inRange(a.timestamp));

    return res.json({
      patients,
      appointments,
      payments,
      refunds,
      prescriptions,
      receptionistActivity,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/reports/export-xlsx', requireAdminPermission('reports'), async (req, res, next) => {
  try {
    const reportType = String(req.query.type || 'appointments');
    const db = getDb();
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(reportType.slice(0, 31));

    const snap = await db.collection(reportType === 'patients' ? 'patients' : reportType === 'payments' ? 'payments' : 'appointments').get();
    const rows = snap.docs.map((d) => d.data());
    if (rows.length > 0) {
      const keys = Object.keys(rows[0]).filter((k) => typeof rows[0][k] !== 'object');
      sheet.columns = keys.map((k) => ({ header: k, key: k, width: 20 }));
      rows.forEach((r) => {
        const flat = {};
        keys.forEach((k) => (flat[k] = r[k]));
        sheet.addRow(flat);
      });
    }

    const exportId = generateRecordId('EXP');
    await db.collection('exportLogs').doc(exportId).set({
      exportId,
      reportType,
      format: 'xlsx',
      exportedBy: req.user.uid,
      recordCount: rows.length,
      timestamp: new Date().toISOString(),
    });

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'admin',
      action: 'REPORT_EXPORTED_XLSX',
      recordType: 'export',
      recordId: exportId,
      newValue: { reportType, recordCount: rows.length },
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="medinest-${reportType}.xlsx"`);
    await workbook.xlsx.write(res);
    return res.end();
  } catch (err) {
    return next(err);
  }
});

const BACKUP_COLLECTIONS = [
  'users',
  'patients',
  'doctors',
  'admins',
  'receptionists',
  'departments',
  'services',
  'appointments',
  'payments',
  'invoices',
  'refunds',
  'prescriptions',
  'medicalRecords',
  'leaveRequests',
  'complaints',
  'hospitalSettings',
  'websiteSettings',
  'mediaAssets',
  'auditLogs',
  'receptionistActivity',
];

router.get('/backups/logs', requireAdminPermission('backups'), async (req, res, next) => {
  try {
    const db = getDb();
    const [bSnap, eSnap] = await Promise.all([db.collection('backupLogs').get(), db.collection('exportLogs').get()]);
    return res.json({
      backupLogs: bSnap.docs.map((d) => d.data()).sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || '')),
      exportLogs: eSnap.docs.map((d) => d.data()).sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/backups/export-zip', requireAdminPermission('backups'), async (req, res, next) => {
  try {
    const db = getDb();
    const payload = {};
    let totalRecords = 0;
    for (const col of BACKUP_COLLECTIONS) {
      const snap = await db.collection(col).get();
      payload[col] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      totalRecords += payload[col].length;
    }

    const backupId = generateRecordId('BKP');
    const now = new Date().toISOString();

    await db.collection('backupLogs').doc(backupId).set({
      backupId,
      type: 'zip',
      status: 'Completed',
      triggeredBy: req.user.uid,
      recordCount: totalRecords,
      timestamp: now,
    });

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'admin',
      action: 'DATABASE_BACKUP_ZIP_EXPORTED',
      recordType: 'backup',
      recordId: backupId,
      newValue: { totalRecords },
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="medinest-backup-${now.slice(0, 10)}.zip"`);

    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.pipe(res);
    archive.append(JSON.stringify({ exportedAt: now, backupId, collections: payload }, null, 2), {
      name: `medinest-firestore-backup-${now.slice(0, 10)}.json`,
    });
    await archive.finalize();
  } catch (err) {
    return next(err);
  }
});

export default router;
