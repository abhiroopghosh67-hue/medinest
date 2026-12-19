import express from 'express';
import { getDb } from '../config/firebaseAdmin.js';
import { requireAuth, requireRole, requireAdminPermission } from '../middleware/auth.js';
import { appointmentReserveSchema, paymentSubmitSchema } from '../validators/schemas.js';
import { sanitizePayload, generateRecordId } from '../utils/sanitize.js';
import { generateDailySlots } from '../utils/slotEngine.js';
import {
  writeAuditLog,
  writeReceptionistActivity,
  createNotification,
} from '../services/auditService.js';

const router = express.Router();

/**
 * Atomically reserve a doctor slot for 1 hour using Firestore Transactions.
 * Prevents double booking, respects approved doctor leave, and saves an immutable patient snapshot.
 */
router.post('/appointments/reserve', requireAuth, requireRole('patient', 'receptionist', 'admin'), async (req, res, next) => {
  try {
    const clean = sanitizePayload(req.body);
    const data = appointmentReserveSchema.parse(clean);
    const db = getDb();

    // Check maintenance mode for patients
    if (req.user.role === 'patient') {
      const webSnap = await db.collection('websiteSettings').doc('main').get();
      if (webSnap.exists && webSnap.data().maintenanceMode) {
        return res.status(503).json({
          error: webSnap.data().maintenanceMessage || 'Booking is paused during scheduled maintenance.',
        });
      }
    }

    const targetPatientId = req.user.role === 'patient' ? req.user.patientId : data.patientId;
    if (!targetPatientId) {
      return res.status(400).json({ error: 'Patient ID is required.' });
    }

    const [patSnap, docSnap, leavesSnap, availSnap] = await Promise.all([
      db.collection('patients').doc(targetPatientId).get(),
      db.collection('doctors').doc(data.doctorId).get(),
      db
        .collection('leaveRequests')
        .where('doctorId', '==', data.doctorId)
        .where('leaveDate', '==', data.date)
        .where('status', '==', 'Approved')
        .get(),
      db
        .collection('doctorAvailability')
        .where('doctorId', '==', data.doctorId)
        .where('date', '==', data.date)
        .get(),
    ]);

    if (!patSnap.exists) return res.status(404).json({ error: 'Patient record not found.' });
    if (!docSnap.exists) return res.status(404).json({ error: 'Doctor not found.' });

    const patient = patSnap.data();
    const doctor = docSnap.data();
    if (doctor.status !== 'active') {
      return res.status(400).json({ error: 'Selected doctor is currently inactive.' });
    }

    const slotLockId = `${data.doctorId}_${data.date}_${data.slotStart.replace(':', '-')}`;
    const lockRef = db.collection('slotLocks').doc(slotLockId);
    const appointmentId = generateRecordId('APT');
    const invoiceNumber = generateRecordId('INV');
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const reservedUntilMs = nowMs + 60 * 60 * 1000; // 1 hour temporary slot hold

    const consultationFee = Number(doctor.consultationFee || 0);
    const advanceRequired = Math.ceil(consultationFee * 0.5);

    let createdAppointment = null;

    await db.runTransaction(async (tx) => {
      const existingAptsSnap = await tx.get(
        db.collection('appointments').where('doctorId', '==', data.doctorId).where('date', '==', data.date)
      );
      const existingApts = existingAptsSnap.docs.map((d) => d.data());

      // Validate slot against working hours, approved leaves & existing bookings
      const daily = generateDailySlots({
        date: data.date,
        workingDays: doctor.availableDays,
        sessions: doctor.sessions,
        consultationDurationMinutes: doctor.consultationDurationMinutes,
        approvedLeaves: leavesSnap.docs.map((d) => d.data()),
        blockedDates: availSnap.docs.some((d) => d.data().isBlockedDate) ? [data.date] : [],
        existingAppointments: existingApts,
        nowMs,
      });

      const targetSlot = daily.slots.find((s) => s.slotStart === data.slotStart);
      if (!targetSlot) {
        throw Object.assign(new Error('Selected time slot does not match doctor working hours.'), { statusCode: 400 });
      }
      if (!targetSlot.available) {
        throw Object.assign(new Error(`Slot unavailable: ${targetSlot.reason}`), { statusCode: 409 });
      }

      const lockSnap = await tx.get(lockRef);
      if (lockSnap.exists) {
        const lockData = lockSnap.data();
        const lockActive =
          lockData.status !== 'Released' &&
          lockData.status !== 'Cancelled' &&
          (!lockData.reservedUntilMs || lockData.reservedUntilMs > nowMs || lockData.paidAdvance);
        if (lockActive) {
          throw Object.assign(new Error('This time slot was just reserved by another patient.'), { statusCode: 409 });
        }
      }

      // Immutable snapshot of patient profile at booking time
      const patientSnapshot = {
        patientId: patient.patientId,
        fullName: patient.fullName,
        mobile: patient.mobile,
        age: patient.age,
        gender: patient.gender,
        address: patient.address,
        bloodGroup: patient.bloodGroup || '',
      };

      createdAppointment = {
        appointmentId,
        branchId: 'main-branch',
        patientId: patient.patientId,
        patientUid: patient.uid || '',
        patientName: patient.fullName,
        patientSnapshot,
        doctorId: doctor.doctorId,
        doctorUid: doctor.uid || '',
        doctorName: doctor.name,
        departmentId: doctor.departmentId,
        departmentName: doctor.departmentName || '',
        consultationDurationMinutes: doctor.consultationDurationMinutes || 15,
        date: data.date,
        slotStart: targetSlot.slotStart,
        slotEnd: targetSlot.slotEnd,
        slotLabel: targetSlot.label,
        slotLockId,
        notes: data.notes || '',
        status: 'Slot Reserved',
        paymentStatus: 'Unpaid',
        consultationFee,
        advanceRequired,
        totalPaid: 0,
        fullPaymentVerified: false,
        tokenNumber: null,
        reservedUntil: new Date(reservedUntilMs).toISOString(),
        reservedUntilMs,
        invoiceNumber,
        bookedByRole: req.user.role,
        bookedByUid: req.user.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const invoiceDoc = {
        invoiceNumber,
        branchId: 'main-branch',
        appointmentId,
        patientId: patient.patientId,
        patientUid: patient.uid || '',
        patientNameSnapshot: patient.fullName,
        doctorId: doctor.doctorId,
        doctorName: doctor.name,
        departmentName: doctor.departmentName || '',
        appointmentDate: data.date,
        slotLabel: targetSlot.label,
        consultationFee,
        advancePaid: 0,
        remainingAmount: consultationFee,
        totalPaid: 0,
        paymentStatus: 'Unpaid',
        paymentReferences: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      tx.set(lockRef, {
        slotLockId,
        appointmentId,
        doctorId: doctor.doctorId,
        date: data.date,
        slotStart: targetSlot.slotStart,
        status: 'Reserved',
        paidAdvance: false,
        reservedUntilMs,
        updatedAt: nowIso,
      });
      tx.set(db.collection('appointments').doc(appointmentId), createdAppointment);
      tx.set(db.collection('invoices').doc(invoiceNumber), invoiceDoc);
    });

    if (patient.uid) {
      await createNotification({
        userUid: patient.uid,
        role: 'patient',
        type: 'Appointment Booking',
        title: 'Slot Reserved for 1 Hour',
        message: `Slot ${createdAppointment.slotLabel} with ${doctor.name} on ${data.date} is held for 1 hour. Submit at least 50% advance (Rs. ${advanceRequired}) to confirm.`,
        relatedId: appointmentId,
      });
    }

    if (req.user.role === 'receptionist') {
      await writeReceptionistActivity({
        receptionistId: req.user.receptionistId || req.user.uid,
        receptionistName: req.user.email,
        action: 'Appointment Created',
        patientId: patient.patientId,
        appointmentId,
      });
    }

    await writeAuditLog({
      userId: req.user.uid,
      userRole: req.user.role,
      action: 'APPOINTMENT_SLOT_RESERVED',
      recordType: 'appointment',
      recordId: appointmentId,
      newValue: { date: data.date, slotStart: data.slotStart, doctorId: data.doctorId },
    });

    return res.status(201).json({ appointment: createdAppointment });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Invalid appointment reservation input.' });
    }
    if (err.statusCode) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    return next(err);
  }
});

/**
 * Submit online UTR payment (Patient) or record offline Cash/UPI payment (Receptionist/Admin).
 */
router.post('/payments/submit', requireAuth, requireRole('patient', 'receptionist', 'admin'), async (req, res, next) => {
  try {
    const clean = sanitizePayload(req.body);
    const data = paymentSubmitSchema.parse(clean);
    const db = getDb();

    const aptRef = db.collection('appointments').doc(data.appointmentId);
    const aptSnap = await aptRef.get();
    if (!aptSnap.exists) return res.status(404).json({ error: 'Appointment not found.' });
    const apt = aptSnap.data();

    if (req.user.role === 'patient' && apt.patientId !== req.user.patientId) {
      return res.status(403).json({ error: 'You cannot submit payment for another patient.' });
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (apt.status === 'Slot Reserved' && apt.reservedUntilMs && apt.reservedUntilMs <= nowMs && Number(apt.totalPaid || 0) === 0) {
      await aptRef.update({ status: 'Cancelled', cancellationReason: 'Reservation expired (1 hour timeout)', updatedAt: nowIso });
      await db.collection('slotLocks').doc(apt.slotLockId).update({ status: 'Released', updatedAt: nowIso });
      return res.status(410).json({ error: 'Slot reservation expired after 1 hour. Please book an available slot again.' });
    }

    if (data.method === 'UPI_MANUAL' && (!data.utrNumber || data.utrNumber.length < 4)) {
      return res.status(400).json({ error: 'A valid UPI UTR / Reference Number is required.' });
    }

    const isOfflineInstant = req.user.role !== 'patient' && ['CASH', 'UPI_OFFLINE'].includes(data.method);
    const paymentId = generateRecordId('PAY');

    let updatedApt = null;

    await db.runTransaction(async (tx) => {
      const freshAptSnap = await tx.get(aptRef);
      const freshApt = freshAptSnap.data();
      const invRef = db.collection('invoices').doc(freshApt.invoiceNumber);
      const invSnap = await tx.get(invRef);
      const inv = invSnap.data();

      const paymentDoc = {
        paymentId,
        branchId: 'main-branch',
        appointmentId: freshApt.appointmentId,
        invoiceNumber: freshApt.invoiceNumber,
        patientId: freshApt.patientId,
        patientUid: freshApt.patientUid || '',
        stage: data.stage,
        amount: data.amount,
        method: data.method,
        utrNumber: data.utrNumber || (data.method === 'CASH' ? `CASH-${paymentId.slice(-6)}` : ''),
        status: isOfflineInstant ? 'Approved' : 'Pending Verification',
        submittedByRole: req.user.role,
        submittedByUid: req.user.uid,
        verifiedBy: isOfflineInstant ? req.user.uid : '',
        verifiedAt: isOfflineInstant ? nowIso : '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      tx.set(db.collection('payments').doc(paymentId), paymentDoc);

      if (isOfflineInstant) {
        const newTotalPaid = Math.min(freshApt.consultationFee, Number(freshApt.totalPaid || 0) + Number(data.amount));
        const fullVerified = newTotalPaid >= freshApt.consultationFee;
        const nextStatus =
          freshApt.status === 'Slot Reserved' || freshApt.status === 'Pending Payment'
            ? 'Confirmed'
            : freshApt.status;

        updatedApt = {
          totalPaid: newTotalPaid,
          fullPaymentVerified: fullVerified,
          paymentStatus: fullVerified ? 'Paid (100%)' : 'Partial (50% Verified)',
          status: nextStatus,
          updatedAt: nowIso,
        };
        tx.update(aptRef, updatedApt);
        tx.update(db.collection('slotLocks').doc(freshApt.slotLockId), {
          paidAdvance: true,
          status: 'Booked',
          updatedAt: nowIso,
        });
        tx.update(invRef, {
          advancePaid: inv.advancePaid || (newTotalPaid >= freshApt.advanceRequired ? freshApt.advanceRequired : newTotalPaid),
          totalPaid: newTotalPaid,
          remainingAmount: Math.max(0, freshApt.consultationFee - newTotalPaid),
          paymentStatus: fullVerified ? 'Paid (100%)' : 'Partial (50%)',
          paymentReferences: [...(inv.paymentReferences || []), paymentDoc.utrNumber],
          updatedAt: nowIso,
        });
      } else {
        const nextStatus = freshApt.status === 'Slot Reserved' ? 'Pending Verification' : freshApt.status;
        updatedApt = {
          status: nextStatus,
          paymentStatus: 'Pending Verification',
          updatedAt: nowIso,
        };
        tx.update(aptRef, updatedApt);
        tx.update(db.collection('slotLocks').doc(freshApt.slotLockId), {
          paidAdvance: true, // Hold slot while Admin verifies submitted UTR
          updatedAt: nowIso,
        });
      }
    });

    if (req.user.role === 'receptionist') {
      await writeReceptionistActivity({
        receptionistId: req.user.receptionistId || req.user.uid,
        receptionistName: req.user.email,
        action: 'Payment Recorded',
        patientId: apt.patientId,
        appointmentId: apt.appointmentId,
        result: `Recorded ${data.method} Rs. ${data.amount}`,
      });
    }

    if (apt.patientUid) {
      await createNotification({
        userUid: apt.patientUid,
        role: 'patient',
        type: isOfflineInstant ? 'Payment Verified' : 'Payment Submitted',
        title: isOfflineInstant ? 'Payment Recorded' : 'Payment Submitted for Verification',
        message: isOfflineInstant
          ? `Payment of Rs. ${data.amount} recorded for ${apt.appointmentId}.`
          : `UTR ${data.utrNumber} for Rs. ${data.amount} submitted. Admin verification is pending.`,
        relatedId: apt.appointmentId,
      });
    }

    const io = req.app.get('io');
    if (io) {
      io.to(`doctor:${apt.doctorId}:${apt.date}`).emit('queue:updated', { doctorId: apt.doctorId, date: apt.date });
      if (apt.patientUid) io.to(`user:${apt.patientUid}`).emit('appointment:updated', { appointmentId: apt.appointmentId });
    }

    return res.status(201).json({ ok: true, paymentId, appointmentUpdate: updatedApt });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Invalid payment submission data.' });
    }
    return next(err);
  }
});

/**
 * Admin verifies or rejects an online manual UPI payment.
 * Approving 100% totalPaid immediately unlocks queue eligibility in real time.
 */
router.post('/payments/:paymentId/verify', requireAuth, requireAdminPermission('payments'), async (req, res, next) => {
  try {
    const { paymentId } = req.params;
    const decision = req.body?.decision === 'Approved' ? 'Approved' : 'Rejected';
    const note = sanitizePayload(req.body?.note || '');
    const db = getDb();
    const payRef = db.collection('payments').doc(paymentId);
    const paySnap = await payRef.get();
    if (!paySnap.exists) return res.status(404).json({ error: 'Payment record not found.' });
    const payment = paySnap.data();

    if (payment.status !== 'Pending Verification') {
      return res.status(400).json({ error: `Payment already processed as '${payment.status}'.` });
    }

    const nowIso = new Date().toISOString();
    let updatedAppointment = null;

    await db.runTransaction(async (tx) => {
      const aptRef = db.collection('appointments').doc(payment.appointmentId);
      const aptSnap = await tx.get(aptRef);
      const apt = aptSnap.data();
      const invRef = db.collection('invoices').doc(apt.invoiceNumber);
      const invSnap = await tx.get(invRef);
      const inv = invSnap.data();

      tx.update(payRef, {
        status: decision,
        verificationNote: note,
        verifiedBy: req.user.uid,
        verifiedAt: nowIso,
        updatedAt: nowIso,
      });

      if (decision === 'Approved') {
        const newTotalPaid = Math.min(apt.consultationFee, Number(apt.totalPaid || 0) + Number(payment.amount));
        const fullVerified = newTotalPaid >= apt.consultationFee;
        const nextStatus = ['Slot Reserved', 'Pending Payment', 'Pending Verification', 'Pending Approval'].includes(apt.status)
          ? 'Confirmed'
          : apt.status;

        updatedAppointment = {
          totalPaid: newTotalPaid,
          fullPaymentVerified: fullVerified,
          paymentStatus: fullVerified ? 'Paid (100%)' : 'Partial (50% Verified)',
          status: nextStatus,
          updatedAt: nowIso,
        };
        tx.update(aptRef, updatedAppointment);
        tx.update(db.collection('slotLocks').doc(apt.slotLockId), {
          status: 'Booked',
          paidAdvance: true,
          updatedAt: nowIso,
        });
        tx.update(invRef, {
          advancePaid: Math.min(apt.advanceRequired, newTotalPaid),
          totalPaid: newTotalPaid,
          remainingAmount: Math.max(0, apt.consultationFee - newTotalPaid),
          paymentStatus: fullVerified ? 'Paid (100%)' : 'Partial (50%)',
          paymentReferences: [...(inv.paymentReferences || []), payment.utrNumber],
          updatedAt: nowIso,
        });
      } else {
        const priorPaid = Number(apt.totalPaid || 0);
        updatedAppointment = {
          paymentStatus: priorPaid > 0 ? 'Partial (50% Verified)' : 'Rejected',
          status: priorPaid > 0 ? apt.status : 'Pending Payment',
          updatedAt: nowIso,
        };
        tx.update(aptRef, updatedAppointment);
      }
    });

    if (payment.patientUid) {
      await createNotification({
        userUid: payment.patientUid,
        role: 'patient',
        type: decision === 'Approved' ? 'Payment Verified' : 'Payment Rejected',
        title: decision === 'Approved' ? 'Payment Verified' : 'Payment Verification Rejected',
        message:
          decision === 'Approved'
            ? updatedAppointment.fullPaymentVerified
              ? `Full 100% payment verified for ${payment.appointmentId}. Your active queue eligibility is now unlocked.`
              : `50% advance payment verified for ${payment.appointmentId}. Complete the remaining 50% to unlock your queue position.`
            : `Payment ${payment.utrNumber} was rejected. ${note || 'Please verify your UTR and submit again.'}`,
        relatedId: payment.appointmentId,
      });
    }

    await writeAuditLog({
      userId: req.user.uid,
      userRole: req.user.role,
      action: `PAYMENT_${decision.toUpperCase()}`,
      recordType: 'payment',
      recordId: paymentId,
      previousValue: { status: 'Pending Verification' },
      newValue: { status: decision, amount: payment.amount, appointmentId: payment.appointmentId },
    });

    const aptFull = (await db.collection('appointments').doc(payment.appointmentId).get()).data();
    const io = req.app.get('io');
    if (io && aptFull) {
      io.to(`doctor:${aptFull.doctorId}:${aptFull.date}`).emit('queue:updated', {
        doctorId: aptFull.doctorId,
        date: aptFull.date,
      });
      if (aptFull.patientUid) io.to(`user:${aptFull.patientUid}`).emit('appointment:updated', { appointmentId: aptFull.appointmentId });
    }

    return res.json({ ok: true, decision, appointment: aptFull });
  } catch (err) {
    return next(err);
  }
});

export default router;
