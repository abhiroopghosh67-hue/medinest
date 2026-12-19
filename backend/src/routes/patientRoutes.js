import express from 'express';
import { z } from 'zod';
import { getDb } from '../config/firebaseAdmin.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { patientProfileUpdateSchema } from '../validators/schemas.js';
import { sanitizePayload, generateRecordId } from '../utils/sanitize.js';
import { writeAuditLog, createNotification } from '../services/auditService.js';

const router = express.Router();

router.use(requireAuth, requireRole('patient'));

router.get('/dashboard', async (req, res, next) => {
  try {
    const db = getDb();
    const { patientId, uid } = req.user;

    const [patSnap, aptSnap, rxSnap, invSnap, recSnap, ntfSnap, labRepSnap] = await Promise.all([
      db.collection('patients').doc(patientId).get(),
      db.collection('appointments').where('patientId', '==', patientId).get(),
      db.collection('prescriptions').where('patientId', '==', patientId).get(),
      db.collection('invoices').where('patientId', '==', patientId).get(),
      db.collection('medicalRecords').where('patientId', '==', patientId).get(),
      db.collection('notifications').where('userUid', '==', uid).get(),
      db.collection('labReports').where('patientId', '==', patientId).get(),
    ]);

    const appointments = aptSnap.docs
      .map((d) => d.data())
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const prescriptions = rxSnap.docs
      .map((d) => d.data())
      .filter((r) => r.status !== 'SoftDeleted')
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const invoices = invSnap.docs
      .map((d) => d.data())
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const medicalRecords = recSnap.docs
      .map((d) => d.data())
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const nowMs = Date.now();
    const notifications = ntfSnap.docs
      .map((d) => d.data())
      .filter((n) => !n.expiresAtMs || n.expiresAtMs > nowMs)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const labReports = labRepSnap.docs.map((d) => d.data());

    const upcomingStatuses = new Set([
      'Slot Reserved',
      'Pending Payment',
      'Pending Verification',
      'Pending Approval',
      'Confirmed',
      'Checked In',
      'Waiting',
      'Called',
      'In Consultation',
    ]);

    const upcomingAppointments = appointments.filter((a) => upcomingStatuses.has(a.status));
    const completedConsultations = appointments.filter((a) => a.status === 'Completed').length;
    const pendingPayments = appointments.filter((a) => !a.fullPaymentVerified && a.status !== 'Cancelled').length;

    return res.json({
      patient: patSnap.data(),
      stats: {
        totalAppointments: appointments.length,
        upcomingAppointments: upcomingAppointments.length,
        completedConsultations,
        pendingPayments,
        activePrescriptions: prescriptions.length,
        availableReports: labReports.length,
      },
      nextAppointment: upcomingAppointments[0] || null,
      recentPrescriptions: prescriptions.slice(0, 5),
      latestMedicalRecords: medicalRecords.slice(0, 5),
      recentInvoices: invoices.slice(0, 5),
      notifications: notifications.slice(0, 10),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * Update patient profile without altering historical appointment snapshots.
 */
router.put('/profile', async (req, res, next) => {
  try {
    const clean = sanitizePayload(req.body);
    const updates = patientProfileUpdateSchema.parse(clean);
    const db = getDb();
    const { patientId, uid } = req.user;
    const patRef = db.collection('patients').doc(patientId);
    const patSnap = await patRef.get();
    if (!patSnap.exists) {
      return res.status(404).json({ error: 'Patient profile not found.' });
    }
    const previous = patSnap.data();

    let age = previous.age;
    if (updates.dob) {
      const birthYear = Number(String(updates.dob).slice(0, 4));
      if (!Number.isNaN(birthYear) && birthYear > 1900) {
        age = Math.max(0, new Date().getFullYear() - birthYear);
      }
    }

    const now = new Date().toISOString();
    const nextData = {
      ...updates,
      age,
      updatedAt: now,
      updatedBy: uid,
    };

    await patRef.update(nextData);
    if (updates.preferredLanguage) {
      await db.collection('users').doc(uid).update({
        preferredLanguage: updates.preferredLanguage,
        updatedAt: now,
      });
    }

    await writeAuditLog({
      userId: uid,
      userRole: 'patient',
      action: 'PATIENT_PROFILE_UPDATED',
      recordType: 'patient',
      recordId: patientId,
      previousValue: { fullName: previous.fullName, mobile: previous.mobile },
      newValue: { fullName: updates.fullName || previous.fullName, mobile: updates.mobile || previous.mobile },
    });

    const updatedSnap = await patRef.get();
    return res.json({ patient: updatedSnap.data() });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Invalid profile update values.' });
    }
    return next(err);
  }
});

router.get('/appointments', async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('appointments').where('patientId', '==', req.user.patientId).get();
    const list = snap.docs
      .map((d) => d.data())
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return res.json({ appointments: list });
  } catch (err) {
    return next(err);
  }
});

router.post('/appointments/:appointmentId/cancel', async (req, res, next) => {
  try {
    const { appointmentId } = req.params;
    const reason = sanitizePayload(req.body?.reason || 'Cancelled by patient');
    const db = getDb();
    const aptRef = db.collection('appointments').doc(appointmentId);
    const aptSnap = await aptRef.get();
    if (!aptSnap.exists) return res.status(404).json({ error: 'Appointment not found.' });
    const apt = aptSnap.data();

    if (apt.patientId !== req.user.patientId) {
      return res.status(403).json({ error: 'You cannot cancel another patient appointment.' });
    }
    if (['Completed', 'Cancelled', 'In Consultation'].includes(apt.status)) {
      return res.status(400).json({ error: `Appointment in status '${apt.status}' cannot be cancelled.` });
    }

    const scheduledMs = new Date(`${apt.date}T${apt.slotStart}:00`).getTime();
    const hoursDiff = (scheduledMs - Date.now()) / (1000 * 60 * 60);
    if (hoursDiff < 24) {
      return res.status(400).json({
        error: 'Online cancellation is disabled within 24 hours of the scheduled appointment time.',
      });
    }

    const now = new Date().toISOString();
    const totalPaid = Number(apt.totalPaid || 0);
    const refundAmount = Math.round(totalPaid * 0.9 * 100) / 100;
    const deductionAmount = Math.round(totalPaid * 0.1 * 100) / 100;
    let refundRecord = null;

    await db.runTransaction(async (tx) => {
      tx.update(aptRef, {
        status: 'Cancelled',
        cancellationReason: reason,
        cancelledAt: now,
        cancelledBy: req.user.uid,
        updatedAt: now,
      });

      if (totalPaid > 0) {
        const refundId = generateRecordId('RFD');
        refundRecord = {
          refundId,
          branchId: 'main-branch',
          appointmentId,
          patientId: apt.patientId,
          patientUid: req.user.uid,
          originalPaid: totalPaid,
          refundAmount,
          deductionAmount,
          deductionPercent: 10,
          refundPercent: 90,
          processingWindow: '7-14 business days',
          reason,
          status: 'Pending Admin Processing',
          createdAt: now,
          updatedAt: now,
        };
        tx.set(db.collection('refunds').doc(refundId), refundRecord);
      }
    });

    await createNotification({
      userUid: req.user.uid,
      role: 'patient',
      type: 'Appointment Cancelled',
      title: 'Appointment Cancelled',
      message:
        totalPaid > 0
          ? `Appointment ${appointmentId} cancelled. A 90% refund (Rs. ${refundAmount}) will be processed manually within 7-14 business days.`
          : `Appointment ${appointmentId} has been cancelled.`,
      relatedId: appointmentId,
    });

    await writeAuditLog({
      userId: req.user.uid,
      userRole: 'patient',
      action: 'APPOINTMENT_CANCELLED_BY_PATIENT',
      recordType: 'appointment',
      recordId: appointmentId,
      previousValue: { status: apt.status },
      newValue: { status: 'Cancelled', refundAmount },
    });

    return res.json({ ok: true, refund: refundRecord });
  } catch (err) {
    return next(err);
  }
});

/**
 * Live queue visibility strictly enforces 100% verified consultation payment.
 */
router.get('/queue', async (req, res, next) => {
  try {
    const db = getDb();
    const aptSnap = await db.collection('appointments').where('patientId', '==', req.user.patientId).get();
    const activeApts = aptSnap.docs
      .map((d) => d.data())
      .filter((a) => !['Completed', 'Cancelled', 'Skipped'].includes(a.status));

    const queueItems = [];
    for (const apt of activeApts) {
      if (!apt.fullPaymentVerified) {
        queueItems.push({
          appointmentId: apt.appointmentId,
          doctorId: apt.doctorId,
          doctorName: apt.doctorName,
          date: apt.date,
          slotLabel: apt.slotLabel,
          status: apt.status,
          fullPaymentVerified: false,
          consultationFee: apt.consultationFee,
          totalPaid: apt.totalPaid || 0,
          remainingAmount: Math.max(0, Number(apt.consultationFee) - Number(apt.totalPaid || 0)),
          queueLockedMessage:
            'Complete 100% of the consultation payment and verification to unlock your active queue position.',
        });
        continue;
      }

      const docAptsSnap = await db
        .collection('appointments')
        .where('doctorId', '==', apt.doctorId)
        .where('date', '==', apt.date)
        .get();
      const eligibleQueue = docAptsSnap.docs
        .map((d) => d.data())
        .filter(
          (a) =>
            a.fullPaymentVerified &&
            ['Confirmed', 'Checked In', 'Waiting', 'Called', 'In Consultation'].includes(a.status)
        )
        .sort((a, b) => (a.tokenNumber || 9999) - (b.tokenNumber || 9999));

      const serving = eligibleQueue.find((a) => ['Called', 'In Consultation'].includes(a.status));
      const myIndex = eligibleQueue.findIndex((a) => a.appointmentId === apt.appointmentId);
      const ahead = myIndex > 0 ? myIndex : 0;
      const estWaitMinutes = ahead * Number(apt.consultationDurationMinutes || 15);

      queueItems.push({
        appointmentId: apt.appointmentId,
        doctorId: apt.doctorId,
        doctorName: apt.doctorName,
        date: apt.date,
        slotLabel: apt.slotLabel,
        status: apt.status,
        fullPaymentVerified: true,
        tokenNumber: apt.tokenNumber || null,
        currentServingToken: serving?.tokenNumber || null,
        patientsAhead: ahead,
        estimatedWaitingMinutes: estWaitMinutes,
      });
    }

    return res.json({ queueItems });
  } catch (err) {
    return next(err);
  }
});

router.get('/medical-history', async (req, res, next) => {
  try {
    const db = getDb();
    const { patientId } = req.user;
    const [recSnap, rxSnap, labSnap] = await Promise.all([
      db.collection('medicalRecords').where('patientId', '==', patientId).get(),
      db.collection('prescriptions').where('patientId', '==', patientId).get(),
      db.collection('labReports').where('patientId', '==', patientId).get(),
    ]);
    return res.json({
      medicalRecords: recSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      prescriptions: rxSnap.docs
        .map((d) => d.data())
        .filter((p) => p.status !== 'SoftDeleted')
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      labReports: labSnap.docs.map((d) => d.data()).sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/prescriptions', async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('prescriptions').where('patientId', '==', req.user.patientId).get();
    const prescriptions = snap.docs
      .map((d) => d.data())
      .filter((p) => p.status !== 'SoftDeleted')
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return res.json({ prescriptions });
  } catch (err) {
    return next(err);
  }
});

router.get('/invoices', async (req, res, next) => {
  try {
    const db = getDb();
    const [invSnap, paySnap, refSnap] = await Promise.all([
      db.collection('invoices').where('patientId', '==', req.user.patientId).get(),
      db.collection('payments').where('patientId', '==', req.user.patientId).get(),
      db.collection('refunds').where('patientId', '==', req.user.patientId).get(),
    ]);
    return res.json({
      invoices: invSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      payments: paySnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      refunds: refSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/notifications', async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('notifications').where('userUid', '==', req.user.uid).get();
    const nowMs = Date.now();
    const active = [];
    const expiredIds = [];
    for (const d of snap.docs) {
      const data = d.data();
      if (data.expiresAtMs && data.expiresAtMs <= nowMs) {
        expiredIds.push(d.id);
      } else {
        active.push(data);
      }
    }
    // Enforce 1-month retention policy cleanup
    if (expiredIds.length > 0) {
      const batch = db.batch();
      expiredIds.forEach((id) => batch.delete(db.collection('notifications').doc(id)));
      await batch.commit();
    }
    active.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return res.json({ notifications: active });
  } catch (err) {
    return next(err);
  }
});

router.patch('/notifications/:id/read', async (req, res, next) => {
  try {
    const db = getDb();
    const ref = db.collection('notifications').doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists || snap.data().userUid !== req.user.uid) {
      return res.status(404).json({ error: 'Notification not found.' });
    }
    await ref.update({ isRead: true });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/family', async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('familyMembers').where('primaryPatientId', '==', req.user.patientId).get();
    return res.json({ familyMembers: snap.docs.map((d) => d.data()) });
  } catch (err) {
    return next(err);
  }
});

router.post('/family', async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(120),
      relationship: z.string().min(2).max(60),
      dob: z.string().min(4).max(20),
      gender: z.enum(['Male', 'Female', 'Other']),
      mobile: z.string().min(8).max(20),
      consentGranted: z.boolean().default(false),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();
    const memberId = generateRecordId('FAM');
    const doc = {
      memberId,
      primaryPatientId: req.user.patientId,
      ownerUid: req.user.uid,
      ...data,
      medicalAccessAuthorized: false, // Explicit consent required; never auto-exposed
      createdAt: new Date().toISOString(),
    };
    await db.collection('familyMembers').doc(memberId).set(doc);
    return res.status(201).json({ familyMember: doc });
  } catch (err) {
    return next(err);
  }
});

router.delete('/family/:memberId', async (req, res, next) => {
  try {
    const db = getDb();
    const ref = db.collection('familyMembers').doc(req.params.memberId);
    const snap = await ref.get();
    if (!snap.exists || snap.data().primaryPatientId !== req.user.patientId) {
      return res.status(404).json({ error: 'Family member record not found.' });
    }
    await ref.delete();
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/reminders', async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('medicineReminders').where('patientId', '==', req.user.patientId).get();
    return res.json({ reminders: snap.docs.map((d) => d.data()) });
  } catch (err) {
    return next(err);
  }
});

router.post('/reminders', async (req, res, next) => {
  try {
    const schema = z.object({
      medicineName: z.string().min(1).max(120),
      dosage: z.string().min(1).max(80),
      timeLabel: z.string().min(1).max(60),
      notes: z.string().max(200).optional().default(''),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();
    const reminderId = generateRecordId('REM');
    const doc = {
      reminderId,
      patientId: req.user.patientId,
      patientUid: req.user.uid,
      ...data,
      active: true,
      createdAt: new Date().toISOString(),
    };
    await db.collection('medicineReminders').doc(reminderId).set(doc);
    return res.status(201).json({ reminder: doc });
  } catch (err) {
    return next(err);
  }
});

router.get('/complaints', async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('complaints').where('patientId', '==', req.user.patientId).get();
    return res.json({
      complaints: snap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/complaints', async (req, res, next) => {
  try {
    const schema = z.object({
      category: z.enum([
        'Staff Behaviour',
        'Doctor Availability',
        'Waiting Time',
        'Cleanliness',
        'Billing Issue',
        'General Service Issue',
      ]),
      description: z.string().min(5).max(2000),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();
    const complaintId = generateRecordId('CMP');
    const now = new Date().toISOString();
    const doc = {
      complaintId,
      patientId: req.user.patientId,
      patientUid: req.user.uid,
      ...data,
      status: 'Submitted',
      adminNotes: '',
      createdAt: now,
      updatedAt: now,
    };
    await db.collection('complaints').doc(complaintId).set(doc);
    return res.status(201).json({ complaint: doc });
  } catch (err) {
    return next(err);
  }
});

export default router;
