import express from 'express';
import { z } from 'zod';
import { getDb } from '../config/firebaseAdmin.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { sanitizePayload, generateRecordId } from '../utils/sanitize.js';
import { writeReceptionistActivity, writeAuditLog, createNotification } from '../services/auditService.js';

const router = express.Router();

router.use(requireAuth, requireRole('receptionist', 'admin'));

router.get('/dashboard', async (req, res, next) => {
  try {
    const db = getDb();
    const today = new Date().toISOString().slice(0, 10);
    const [patSnap, aptSnap, paySnap, bedSnap] = await Promise.all([
      db.collection('patients').get(),
      db.collection('appointments').where('date', '==', today).get(),
      db.collection('payments').get(),
      db.collection('beds').get(),
    ]);

    const todayApts = aptSnap.docs
      .map((d) => d.data())
      .sort((a, b) => (a.slotStart || '').localeCompare(b.slotStart || ''));
    const todayRegistrations = patSnap.docs.filter((d) => (d.data().createdAt || '').startsWith(today)).length;
    const todayPayments = paySnap.docs.filter((d) => (d.data().createdAt || '').startsWith(today)).length;

    return res.json({
      stats: {
        todayRegistrations,
        todayAppointments: todayApts.length,
        pendingCheckins: todayApts.filter((a) => a.status === 'Confirmed').length,
        confirmedAppointments: todayApts.filter((a) => a.status === 'Confirmed').length,
        patientsWaiting: todayApts.filter((a) => ['Checked In', 'Waiting'].includes(a.status)).length,
        tokensGenerated: todayApts.filter((a) => Boolean(a.tokenNumber)).length,
        todayPaymentEntries: todayPayments,
      },
      todayAppointments: todayApts,
      beds: bedSnap.docs.map((d) => d.data()),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * Duplicate patient detection by mobile number, name, or Patient ID.
 * Does NOT auto-merge family members who share a mobile number.
 */
router.post('/patients/check-duplicate', async (req, res, next) => {
  try {
    const mobile = String(req.body?.mobile || '').trim();
    const fullName = String(req.body?.fullName || '').trim().toLowerCase();
    const db = getDb();
    const snap = await db.collection('patients').get();
    const matches = snap.docs
      .map((d) => d.data())
      .filter((p) => {
        const sameMobile = mobile && p.mobile === mobile;
        const sameName = fullName && (p.fullName || '').toLowerCase() === fullName;
        return sameMobile || sameName;
      })
      .map((p) => ({
        patientId: p.patientId,
        fullName: p.fullName,
        mobile: p.mobile,
        dob: p.dob,
        gender: p.gender,
        address: p.address,
      }));

    return res.json({ hasPotentialDuplicate: matches.length > 0, matches });
  } catch (err) {
    return next(err);
  }
});

const offlinePatientSchema = z.object({
  fullName: z.string().min(2).max(120),
  mobile: z.string().min(8).max(20),
  dob: z.string().min(4).max(20),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']),
  address: z.string().min(3).max(400),
  email: z.string().email().optional().or(z.literal('')),
  emergencyContact: z.string().min(5).max(120),
  bloodGroup: z.string().max(10).optional().default(''),
  confirmedDistinctFamilyMember: z.boolean().optional().default(false),
});

router.post('/patients', async (req, res, next) => {
  try {
    const clean = sanitizePayload(req.body);
    const data = offlinePatientSchema.parse(clean);
    const db = getDb();

    const patientId = generateRecordId('PAT');
    const qrToken = `MEDINEST:PATIENT:${patientId}`;
    const now = new Date().toISOString();
    const birthYear = Number(String(data.dob).slice(0, 4));
    const age = !Number.isNaN(birthYear) && birthYear > 1900 ? Math.max(0, new Date().getFullYear() - birthYear) : 0;

    const patientDoc = {
      patientId,
      uid: '',
      branchId: 'main-branch',
      fullName: data.fullName,
      googleName: '',
      authEmail: '',
      contactEmail: data.email || '',
      mobile: data.mobile,
      dob: data.dob,
      age,
      gender: data.gender,
      address: data.address,
      emergencyContact: data.emergencyContact,
      bloodGroup: data.bloodGroup || '',
      allergies: [],
      photoUrl: '',
      qrToken,
      preferredLanguage: 'en',
      registrationSource: 'receptionist_offline',
      confirmedDistinctFamilyMember: Boolean(data.confirmedDistinctFamilyMember),
      recordStatus: 'active',
      createdAt: now,
      updatedAt: now,
      createdBy: req.user.uid,
      updatedBy: req.user.uid,
    };

    await db.collection('patients').doc(patientId).set(patientDoc);

    if (req.user.role === 'receptionist') {
      await writeReceptionistActivity({
        receptionistId: req.user.receptionistId || req.user.uid,
        receptionistName: req.user.email,
        action: 'Patient Registered',
        patientId,
        result: `Registered offline patient ${data.fullName}`,
      });
    }

    await writeAuditLog({
      userId: req.user.uid,
      userRole: req.user.role,
      action: 'PATIENT_OFFLINE_REGISTERED',
      recordType: 'patient',
      recordId: patientId,
      newValue: { fullName: data.fullName, mobile: data.mobile },
    });

    return res.status(201).json({ patient: patientDoc });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Please provide all required patient registration details.' });
    }
    return next(err);
  }
});

/**
 * Receptionist patient search (returns demographics & appointments ONLY, NEVER full medical history or clinical notes).
 */
router.get('/patients/search', async (req, res, next) => {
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
      .slice(0, 50)
      .map((p) => ({
        patientId: p.patientId,
        fullName: p.fullName,
        mobile: p.mobile,
        contactEmail: p.contactEmail,
        dob: p.dob,
        age: p.age,
        gender: p.gender,
        address: p.address,
        emergencyContact: p.emergencyContact,
        bloodGroup: p.bloodGroup,
        qrToken: p.qrToken,
        createdAt: p.createdAt,
      }));

    return res.json({ patients });
  } catch (err) {
    return next(err);
  }
});

router.get('/patients/:patientId', async (req, res, next) => {
  try {
    const db = getDb();
    const [patSnap, aptSnap, paySnap] = await Promise.all([
      db.collection('patients').doc(req.params.patientId).get(),
      db.collection('appointments').where('patientId', '==', req.params.patientId).get(),
      db.collection('payments').where('patientId', '==', req.params.patientId).get(),
    ]);
    if (!patSnap.exists) return res.status(404).json({ error: 'Patient not found.' });
    const p = patSnap.data();

    // Explicitly restrict Receptionist from viewing medicalRecords or clinical notes
    return res.json({
      patient: {
        patientId: p.patientId,
        fullName: p.fullName,
        mobile: p.mobile,
        contactEmail: p.contactEmail,
        dob: p.dob,
        age: p.age,
        gender: p.gender,
        address: p.address,
        emergencyContact: p.emergencyContact,
        bloodGroup: p.bloodGroup,
        qrToken: p.qrToken,
      },
      appointments: aptSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      payments: paySnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * Authenticated QR Scanner endpoint. Logs scan event and returns permitted demographics + appointments only.
 */
router.post('/qr/scan', async (req, res, next) => {
  try {
    const raw = String(req.body?.qrData || '').trim();
    const patientId = raw.startsWith('MEDINEST:PATIENT:')
      ? raw.replace('MEDINEST:PATIENT:', '').trim()
      : raw;

    if (!patientId) return res.status(400).json({ error: 'Invalid QR code payload.' });

    const db = getDb();
    const patSnap = await db.collection('patients').doc(patientId).get();
    if (!patSnap.exists) return res.status(404).json({ error: 'No patient found for scanned QR code.' });

    const p = patSnap.data();
    const aptSnap = await db.collection('appointments').where('patientId', '==', patientId).get();

    const scanId = generateRecordId('QRS');
    const now = new Date().toISOString();
    await db.collection('qrScanLogs').doc(scanId).set({
      scanId,
      patientId,
      scannedBy: req.user.uid,
      scannerRole: req.user.role,
      timestamp: now,
    });

    if (req.user.role === 'receptionist') {
      await writeReceptionistActivity({
        receptionistId: req.user.receptionistId || req.user.uid,
        receptionistName: req.user.email,
        action: 'Patient Found via QR',
        patientId,
      });
    }

    return res.json({
      patient: {
        patientId: p.patientId,
        fullName: p.fullName,
        mobile: p.mobile,
        age: p.age,
        gender: p.gender,
        address: p.address,
        bloodGroup: p.bloodGroup,
      },
      appointments: aptSnap.docs.map((d) => d.data()).sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/appointments/:appointmentId/checkin-token', async (req, res, next) => {
  try {
    const { appointmentId } = req.params;
    const db = getDb();
    const aptRef = db.collection('appointments').doc(appointmentId);
    let updated = null;

    await db.runTransaction(async (tx) => {
      const aptSnap = await tx.get(aptRef);
      if (!aptSnap.exists) throw Object.assign(new Error('Appointment not found.'), { statusCode: 404 });
      const apt = aptSnap.data();

      if (['Cancelled', 'Completed'].includes(apt.status)) {
        throw Object.assign(new Error(`Cannot check in appointment with status '${apt.status}'.`), { statusCode: 400 });
      }

      const daySnap = await tx.get(
        db.collection('appointments').where('doctorId', '==', apt.doctorId).where('date', '==', apt.date)
      );
      const maxToken = daySnap.docs.reduce((max, d) => Math.max(max, Number(d.data().tokenNumber || 0)), 0);
      const tokenNumber = apt.tokenNumber || maxToken + 1;
      const nowIso = new Date().toISOString();

      const nextStatus = apt.fullPaymentVerified ? 'Waiting' : 'Checked In';
      updated = {
        tokenNumber,
        status: nextStatus,
        checkedInAt: nowIso,
        checkedInBy: req.user.uid,
        updatedAt: nowIso,
      };
      tx.update(aptRef, updated);
    });

    const aptFull = (await aptRef.get()).data();
    if (req.user.role === 'receptionist') {
      await writeReceptionistActivity({
        receptionistId: req.user.receptionistId || req.user.uid,
        receptionistName: req.user.email,
        action: 'Check-In & Token Generated',
        patientId: aptFull.patientId,
        appointmentId,
        result: `Token #${aptFull.tokenNumber}`,
      });
    }

    if (aptFull.patientUid) {
      await createNotification({
        userUid: aptFull.patientUid,
        role: 'patient',
        type: 'Queue Update',
        title: `Checked In - Token #${aptFull.tokenNumber}`,
        message: aptFull.fullPaymentVerified
          ? `You are checked in with Token #${aptFull.tokenNumber} and eligible for consultation.`
          : `Checked in with Token #${aptFull.tokenNumber}. Complete the remaining consultation payment to enter the live queue.`,
        relatedId: appointmentId,
      });
    }

    const io = req.app.get('io');
    if (io) io.to(`doctor:${aptFull.doctorId}:${aptFull.date}`).emit('queue:updated', { doctorId: aptFull.doctorId, date: aptFull.date });

    return res.json({ appointment: aptFull });
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    return next(err);
  }
});

router.get('/admissions', async (req, res, next) => {
  try {
    const db = getDb();
    const [admSnap, bedSnap] = await Promise.all([db.collection('admissions').get(), db.collection('beds').get()]);
    return res.json({
      admissions: admSnap.docs.map((d) => d.data()).sort((a, b) => (b.admittedAt || '').localeCompare(a.admittedAt || '')),
      beds: bedSnap.docs.map((d) => d.data()),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/admissions', async (req, res, next) => {
  try {
    const schema = z.object({
      patientId: z.string().min(3).max(100),
      doctorId: z.string().min(3).max(100),
      bedId: z.string().min(1).max(80).optional().default(''),
      reason: z.string().min(3).max(500),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();

    const [patSnap, docSnap] = await Promise.all([
      db.collection('patients').doc(data.patientId).get(),
      db.collection('doctors').doc(data.doctorId).get(),
    ]);
    if (!patSnap.exists) return res.status(404).json({ error: 'Patient not found.' });
    if (!docSnap.exists) return res.status(404).json({ error: 'Doctor not found.' });

    const admissionId = generateRecordId('ADM');
    const nowIso = new Date().toISOString();

    const admDoc = {
      admissionId,
      branchId: 'main-branch',
      patientId: data.patientId,
      patientName: patSnap.data().fullName,
      doctorId: data.doctorId,
      doctorUid: docSnap.data().uid || '',
      doctorName: docSnap.data().name,
      bedId: data.bedId,
      reason: data.reason,
      status: 'Admitted',
      admittedAt: nowIso,
      registeredBy: req.user.uid,
    };

    await db.runTransaction(async (tx) => {
      if (data.bedId) {
        const bedRef = db.collection('beds').doc(data.bedId);
        const bedSnap = await tx.get(bedRef);
        if (!bedSnap.exists || bedSnap.data().status !== 'Available') {
          throw Object.assign(new Error('Selected bed is not available.'), { statusCode: 409 });
        }
        tx.update(bedRef, { status: 'Occupied', currentAdmissionId: admissionId, updatedAt: nowIso });
      }
      tx.set(db.collection('admissions').doc(admissionId), admDoc);
    });

    if (req.user.role === 'receptionist') {
      await writeReceptionistActivity({
        receptionistId: req.user.receptionistId || req.user.uid,
        receptionistName: req.user.email,
        action: 'Admission Registered',
        patientId: data.patientId,
        result: admissionId,
      });
    }

    return res.status(201).json({ admission: admDoc });
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    return next(err);
  }
});

export default router;
