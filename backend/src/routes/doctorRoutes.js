import express from 'express';
import { z } from 'zod';
import { getDb } from '../config/firebaseAdmin.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { prescriptionSchema } from '../validators/schemas.js';
import { sanitizePayload, generateRecordId } from '../utils/sanitize.js';
import { writeAuditLog, createNotification } from '../services/auditService.js';

const router = express.Router();

router.use(requireAuth, requireRole('doctor'));

/**
 * Helper: auto-finalize any prescriptions whose 5-minute edit window has expired.
 */
async function syncExpiredPrescriptionsForDoctor(db, doctorId) {
  const snap = await db
    .collection('prescriptions')
    .where('doctorId', '==', doctorId)
    .where('isLocked', '==', false)
    .get();

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const toLock = snap.docs.filter((d) => {
    const data = d.data();
    return data.status !== 'SoftDeleted' && data.editableUntilMs && data.editableUntilMs <= nowMs;
  });

  if (toLock.length === 0) return;

  await db.runTransaction(async (tx) => {
    for (const rxDoc of toLock) {
      const rx = rxDoc.data();
      tx.update(rxDoc.ref, {
        isLocked: true,
        status: 'Finalized',
        lockedReason: '5-minute edit window expired',
        lockedAt: nowIso,
        updatedAt: nowIso,
      });
      if (rx.appointmentId) {
        const aptRef = db.collection('appointments').doc(rx.appointmentId);
        const aptSnap = await tx.get(aptRef);
        if (aptSnap.exists && aptSnap.data().status !== 'Completed') {
          tx.update(aptRef, {
            status: 'Completed',
            completedAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }
    }
  });
}

router.get('/dashboard', async (req, res, next) => {
  try {
    const db = getDb();
    const { doctorId, uid } = req.user;
    await syncExpiredPrescriptionsForDoctor(db, doctorId);

    const today = new Date().toISOString().slice(0, 10);
    const [docSnap, aptSnap, leaveSnap, msgSnap] = await Promise.all([
      db.collection('doctors').doc(doctorId).get(),
      db.collection('appointments').where('doctorId', '==', doctorId).get(),
      db.collection('leaveRequests').where('doctorId', '==', doctorId).get(),
      db.collection('adminMessages').where('senderUid', '==', uid).get(),
    ]);

    const allAppointments = aptSnap.docs
      .map((d) => d.data())
      .sort((a, b) => `${a.date} ${a.slotStart}`.localeCompare(`${b.date} ${b.slotStart}`));

    const todayAppointments = allAppointments.filter((a) => a.date === today);
    const completed = allAppointments.filter((a) => a.status === 'Completed').length;
    const pending = allAppointments.filter((a) =>
      ['Slot Reserved', 'Pending Payment', 'Pending Verification', 'Pending Approval', 'Confirmed', 'Checked In', 'Waiting'].includes(a.status)
    ).length;

    const waitingList = todayAppointments.filter(
      (a) => a.fullPaymentVerified && ['Confirmed', 'Checked In', 'Waiting'].includes(a.status)
    );
    const currentPatient = todayAppointments.find((a) => ['Called', 'In Consultation'].includes(a.status)) || null;

    return res.json({
      doctor: docSnap.data(),
      stats: {
        todayAppointments: todayAppointments.length,
        totalAppointments: allAppointments.length,
        completedAppointments: completed,
        pendingAppointments: pending,
        patientsWaiting: waitingList.length,
      },
      currentPatient,
      upcomingPatients: waitingList.slice(0, 8),
      todayAppointments,
      leaveRequests: leaveSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      messages: msgSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/appointments', async (req, res, next) => {
  try {
    const db = getDb();
    await syncExpiredPrescriptionsForDoctor(db, req.user.doctorId);
    const snap = await db.collection('appointments').where('doctorId', '==', req.user.doctorId).get();
    const appointments = snap.docs
      .map((d) => d.data())
      .sort((a, b) => `${b.date} ${b.slotStart}`.localeCompare(`${a.date} ${a.slotStart}`));
    return res.json({ appointments });
  } catch (err) {
    return next(err);
  }
});

/**
 * Doctor can ONLY view patient details & medical history if assigned an appointment for that patient.
 */
router.get('/patient/:patientId', async (req, res, next) => {
  try {
    const { patientId } = req.params;
    const db = getDb();
    await syncExpiredPrescriptionsForDoctor(db, req.user.doctorId);

    const assignedSnap = await db
      .collection('appointments')
      .where('doctorId', '==', req.user.doctorId)
      .where('patientId', '==', patientId)
      .get();

    if (assignedSnap.empty) {
      return res.status(403).json({
        error: 'Access denied. You can only view medical records for patients assigned to your appointments.',
      });
    }

    const [patSnap, recSnap, rxSnap] = await Promise.all([
      db.collection('patients').doc(patientId).get(),
      db.collection('medicalRecords').where('patientId', '==', patientId).get(),
      db.collection('prescriptions').where('patientId', '==', patientId).get(),
    ]);

    return res.json({
      patient: patSnap.exists ? patSnap.data() : null,
      assignedAppointments: assignedSnap.docs.map((d) => d.data()),
      medicalRecords: recSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      prescriptions: rxSnap.docs
        .map((d) => d.data())
        .filter((p) => p.status !== 'SoftDeleted')
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * Create a prescription for an assigned, 100%-paid appointment.
 * Editable for 5 minutes unless Doctor moves to Next Patient or clicks Complete Appointment earlier.
 */
router.post('/prescriptions', async (req, res, next) => {
  try {
    const clean = sanitizePayload(req.body);
    const data = prescriptionSchema.parse(clean);
    const db = getDb();

    const [aptSnap, docSnap, patSnap] = await Promise.all([
      db.collection('appointments').doc(data.appointmentId).get(),
      db.collection('doctors').doc(req.user.doctorId).get(),
      db.collection('patients').doc(data.patientId).get(),
    ]);

    if (!aptSnap.exists) return res.status(404).json({ error: 'Appointment not found.' });
    const apt = aptSnap.data();

    if (apt.doctorId !== req.user.doctorId || apt.patientId !== data.patientId) {
      return res.status(403).json({ error: 'Appointment does not belong to this doctor and patient.' });
    }
    if (!apt.fullPaymentVerified) {
      return res.status(403).json({
        error: 'Cannot consult or prescribe until 100% of the consultation fee is verified.',
      });
    }

    const doctor = docSnap.data();
    const patient = patSnap.data();
    const prescriptionId = generateRecordId('RX');
    const recordId = generateRecordId('MED');
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const editableUntilMs = nowMs + 5 * 60 * 1000; // 5-minute edit window

    const prescriptionDoc = {
      prescriptionId,
      recordId,
      branchId: 'main-branch',
      appointmentId: apt.appointmentId,
      patientId: patient.patientId,
      patientUid: patient.uid || '',
      patientName: apt.patientSnapshot?.fullName || patient.fullName,
      doctorId: doctor.doctorId,
      doctorUid: req.user.uid,
      doctorName: doctor.name,
      doctorQualification: doctor.qualification,
      doctorSpecialization: doctor.specialization,
      departmentId: doctor.departmentId,
      departmentName: doctor.departmentName || '',
      prescriptionDate: nowIso.slice(0, 10),
      diagnosis: data.diagnosis,
      symptoms: data.symptoms || '',
      clinicalNotes: data.clinicalNotes || '',
      medicines: data.medicines,
      advice: data.advice || '',
      followUpDate: data.followUpDate || '',
      editableUntil: new Date(editableUntilMs).toISOString(),
      editableUntilMs,
      pdfGeneratedAt: null,
      isLocked: false,
      status: 'Draft',
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: req.user.uid,
    };

    const medicalRecordDoc = {
      recordId,
      branchId: 'main-branch',
      patientId: patient.patientId,
      patientUid: patient.uid || '',
      doctorId: doctor.doctorId,
      doctorUid: req.user.uid,
      doctorName: doctor.name,
      appointmentId: apt.appointmentId,
      prescriptionId,
      diagnosis: data.diagnosis,
      clinicalNotes: data.clinicalNotes || data.symptoms || '',
      allergies: data.allergies || patient.allergies || [],
      followUpDate: data.followUpDate || '',
      attachments: [],
      recordStatus: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: req.user.uid,
    };

    await db.runTransaction(async (tx) => {
      tx.set(db.collection('prescriptions').doc(prescriptionId), prescriptionDoc);
      tx.set(db.collection('medicalRecords').doc(recordId), medicalRecordDoc);
      tx.update(db.collection('appointments').doc(apt.appointmentId), {
        status: 'In Consultation',
        prescriptionId,
        updatedAt: nowIso,
      });
      if (Array.isArray(data.allergies)) {
        tx.update(db.collection('patients').doc(patient.patientId), {
          allergies: data.allergies,
          updatedAt: nowIso,
        });
      }
    });

    if (patient.uid) {
      await createNotification({
        userUid: patient.uid,
        role: 'patient',
        type: 'Prescription Created',
        title: 'Digital Prescription Available',
        message: `Dr. ${doctor.name} created prescription ${prescriptionId} for appointment ${apt.appointmentId}.`,
        relatedId: prescriptionId,
      });
    }

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'doctor',
      action: 'PRESCRIPTION_CREATED',
      recordType: 'prescription',
      recordId: prescriptionId,
      newValue: { appointmentId: apt.appointmentId, patientId: patient.patientId },
    });

    return res.status(201).json({ prescription: prescriptionDoc });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Invalid prescription fields. At least one medicine is required.' });
    }
    return next(err);
  }
});

router.put('/prescriptions/:prescriptionId', async (req, res, next) => {
  try {
    const { prescriptionId } = req.params;
    const db = getDb();
    const rxRef = db.collection('prescriptions').doc(prescriptionId);
    const rxSnap = await rxRef.get();
    if (!rxSnap.exists) return res.status(404).json({ error: 'Prescription not found.' });
    const rx = rxSnap.data();

    if (rx.doctorId !== req.user.doctorId) {
      return res.status(403).json({ error: 'You cannot edit another doctor prescription.' });
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    if (rx.isLocked || (rx.editableUntilMs && rx.editableUntilMs <= nowMs)) {
      await rxRef.update({ isLocked: true, status: 'Finalized', updatedAt: nowIso });
      return res.status(423).json({
        error: 'This prescription is locked and finalized. Editing is no longer permitted.',
      });
    }

    const clean = sanitizePayload(req.body);
    const data = prescriptionSchema.parse({ ...clean, appointmentId: rx.appointmentId, patientId: rx.patientId });

    const updates = {
      diagnosis: data.diagnosis,
      symptoms: data.symptoms || '',
      clinicalNotes: data.clinicalNotes || '',
      medicines: data.medicines,
      advice: data.advice || '',
      followUpDate: data.followUpDate || '',
      updatedAt: nowIso,
    };

    await rxRef.update(updates);
    if (rx.recordId) {
      await db.collection('medicalRecords').doc(rx.recordId).update({
        diagnosis: data.diagnosis,
        clinicalNotes: data.clinicalNotes || data.symptoms || '',
        followUpDate: data.followUpDate || '',
        updatedAt: nowIso,
      });
    }

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'doctor',
      action: 'PRESCRIPTION_EDITED',
      recordType: 'prescription',
      recordId: prescriptionId,
      previousValue: { diagnosis: rx.diagnosis },
      newValue: { diagnosis: data.diagnosis },
    });

    const fresh = (await rxRef.get()).data();
    return res.json({ prescription: fresh });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Invalid prescription update payload.' });
    }
    return next(err);
  }
});

router.post('/prescriptions/:prescriptionId/pdf-generated', async (req, res, next) => {
  try {
    const db = getDb();
    const rxRef = db.collection('prescriptions').doc(req.params.prescriptionId);
    const rxSnap = await rxRef.get();
    if (!rxSnap.exists || rxSnap.data().doctorId !== req.user.doctorId) {
      return res.status(404).json({ error: 'Prescription not found.' });
    }
    const nowIso = new Date().toISOString();
    await rxRef.update({ pdfGeneratedAt: nowIso, updatedAt: nowIso });
    return res.json({ ok: true, pdfGeneratedAt: nowIso });
  } catch (err) {
    return next(err);
  }
});

router.get('/prescriptions', async (req, res, next) => {
  try {
    const db = getDb();
    await syncExpiredPrescriptionsForDoctor(db, req.user.doctorId);
    const snap = await db.collection('prescriptions').where('doctorId', '==', req.user.doctorId).get();
    const prescriptions = snap.docs
      .map((d) => d.data())
      .filter((p) => p.status !== 'SoftDeleted')
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return res.json({ prescriptions });
  } catch (err) {
    return next(err);
  }
});

/**
 * Next Patient workflow:
 * 1. Immediately locks current patient's prescription and completes current appointment.
 * 2. Calls the next eligible patient whose 100% payment is verified.
 */
router.post('/next-patient', async (req, res, next) => {
  try {
    const db = getDb();
    const doctorId = req.user.doctorId;
    const date = String(req.body?.date || new Date().toISOString().slice(0, 10));
    const currentAppointmentId = req.body?.currentAppointmentId || null;
    const nowIso = new Date().toISOString();

    let completedAppointmentId = null;
    let lockedPrescriptionId = null;
    let nextAppointment = null;

    await db.runTransaction(async (tx) => {
      const aptsSnap = await tx.get(
        db.collection('appointments').where('doctorId', '==', doctorId).where('date', '==', date)
      );
      const dayApts = aptsSnap.docs.map((d) => ({ ref: d.ref, data: d.data() }));

      const activeCurrent = currentAppointmentId
        ? dayApts.find((a) => a.data.appointmentId === currentAppointmentId)
        : dayApts.find((a) => ['Called', 'In Consultation'].includes(a.data.status));

      if (activeCurrent) {
        completedAppointmentId = activeCurrent.data.appointmentId;
        tx.update(activeCurrent.ref, {
          status: 'Completed',
          completedAt: nowIso,
          updatedAt: nowIso,
        });
        if (activeCurrent.data.prescriptionId) {
          lockedPrescriptionId = activeCurrent.data.prescriptionId;
          const rxRef = db.collection('prescriptions').doc(activeCurrent.data.prescriptionId);
          tx.update(rxRef, {
            isLocked: true,
            status: 'Finalized',
            lockedReason: 'Doctor moved to next patient',
            lockedAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }

      // Only patients with 100% verified consultation payment can be called
      const eligibleWaiting = dayApts
        .filter(
          (a) =>
            a.data.appointmentId !== completedAppointmentId &&
            a.data.fullPaymentVerified === true &&
            ['Confirmed', 'Checked In', 'Waiting'].includes(a.data.status)
        )
        .sort((a, b) => (a.data.tokenNumber || 9999) - (b.data.tokenNumber || 9999));

      if (eligibleWaiting.length > 0) {
        const chosen = eligibleWaiting[0];
        tx.update(chosen.ref, {
          status: 'Called',
          calledAt: nowIso,
          updatedAt: nowIso,
        });
        nextAppointment = { ...chosen.data, status: 'Called', calledAt: nowIso };
      }
    });

    if (nextAppointment?.patientUid) {
      await createNotification({
        userUid: nextAppointment.patientUid,
        role: 'patient',
        type: 'Queue Update',
        title: 'You Are Being Called for Consultation',
        message: `Please proceed to Dr. ${nextAppointment.doctorName} for appointment ${nextAppointment.appointmentId}.`,
        relatedId: nextAppointment.appointmentId,
      });
    }

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'doctor',
      action: 'DOCTOR_NEXT_PATIENT',
      recordType: 'queue',
      recordId: `${doctorId}_${date}`,
      previousValue: { completedAppointmentId, lockedPrescriptionId },
      newValue: { nextAppointmentId: nextAppointment?.appointmentId || null },
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`doctor:${doctorId}:${date}`).emit('queue:updated', { doctorId, date });
    }

    return res.json({
      ok: true,
      completedAppointmentId,
      lockedPrescriptionId,
      nextAppointment,
      message: nextAppointment
        ? `Called ${nextAppointment.patientName} (Token #${nextAppointment.tokenNumber || '-'}).`
        : 'Previous consultation finalized. No 100%-paid waiting patients remaining.',
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/appointments/:appointmentId/complete', async (req, res, next) => {
  try {
    const db = getDb();
    const { appointmentId } = req.params;
    const aptRef = db.collection('appointments').doc(appointmentId);
    const aptSnap = await aptRef.get();
    if (!aptSnap.exists || aptSnap.data().doctorId !== req.user.doctorId) {
      return res.status(404).json({ error: 'Assigned appointment not found.' });
    }
    const apt = aptSnap.data();
    const nowIso = new Date().toISOString();

    await db.runTransaction(async (tx) => {
      tx.update(aptRef, {
        status: 'Completed',
        completedAt: nowIso,
        updatedAt: nowIso,
      });
      if (apt.prescriptionId) {
        tx.update(db.collection('prescriptions').doc(apt.prescriptionId), {
          isLocked: true,
          status: 'Finalized',
          lockedReason: 'Doctor clicked Complete Appointment',
          lockedAt: nowIso,
          updatedAt: nowIso,
        });
      }
    });

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'doctor',
      action: 'APPOINTMENT_COMPLETED_BY_DOCTOR',
      recordType: 'appointment',
      recordId: appointmentId,
    });

    const io = req.app.get('io');
    if (io) io.to(`doctor:${apt.doctorId}:${apt.date}`).emit('queue:updated', { doctorId: apt.doctorId, date: apt.date });

    return res.json({ ok: true, appointmentId });
  } catch (err) {
    return next(err);
  }
});

router.post('/leaves', async (req, res, next) => {
  try {
    const schema = z.object({
      subject: z.string().min(3).max(160),
      leaveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      startTime: z.string().regex(/^\d{2}:\d{2}$/),
      endTime: z.string().regex(/^\d{2}:\d{2}$/),
      reason: z.string().min(5).max(1000),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();
    const docSnap = await db.collection('doctors').doc(req.user.doctorId).get();
    const leaveId = generateRecordId('LVE');
    const now = new Date().toISOString();

    const leaveDoc = {
      leaveId,
      doctorId: req.user.doctorId,
      doctorUid: req.user.uid,
      doctorName: docSnap.data()?.name || req.user.email,
      ...data,
      status: 'Pending', // Only Admin approval closes slots
      createdAt: now,
      updatedAt: now,
    };
    await db.collection('leaveRequests').doc(leaveId).set(leaveDoc);
    return res.status(201).json({ leaveRequest: leaveDoc });
  } catch (err) {
    return next(err);
  }
});

router.post('/messages', async (req, res, next) => {
  try {
    const schema = z.object({
      category: z.enum(['Leave Request', 'Schedule Request', 'General Request', 'Other Issue']),
      subject: z.string().min(3).max(160),
      description: z.string().min(5).max(2000),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();
    const docSnap = await db.collection('doctors').doc(req.user.doctorId).get();
    const messageId = generateRecordId('MSG');
    const now = new Date().toISOString();
    const msg = {
      messageId,
      senderId: req.user.doctorId,
      senderUid: req.user.uid,
      senderName: docSnap.data()?.name || req.user.email,
      senderRole: 'doctor',
      receiverId: 'admin',
      ...data,
      reply: '',
      status: 'Open',
      createdAt: now,
      updatedAt: now,
    };
    await db.collection('adminMessages').doc(messageId).set(msg);
    return res.status(201).json({ message: msg });
  } catch (err) {
    return next(err);
  }
});

export default router;
