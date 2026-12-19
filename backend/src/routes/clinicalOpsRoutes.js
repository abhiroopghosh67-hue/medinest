import express from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { getDb } from '../config/firebaseAdmin.js';
import { env } from '../config/env.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { publicFormLimiter } from '../middleware/rateLimiters.js';
import { sanitizePayload, generateRecordId, parseImgbbOrImageUrl } from '../utils/sanitize.js';
import { writeAuditLog, createNotification } from '../services/auditService.js';

const router = express.Router();

// ============================================================================
// 1. AI HEALTHCARE ASSISTANT (Safe, Grounded in Hospital Catalog, Non-Diagnostic)
// ============================================================================
router.post('/assistant/ask', publicFormLimiter, async (req, res, next) => {
  try {
    const queryRaw = sanitizePayload(req.body?.question || '');
    if (!queryRaw || queryRaw.length < 2) {
      return res.status(400).json({ error: 'Please enter a valid question.' });
    }
    const q = queryRaw.toLowerCase();

    const emergencyKeywords = ['chest pain', 'unconscious', 'severe bleeding', 'stroke', 'heart attack', 'not breathing', 'suicide', 'emergency'];
    if (emergencyKeywords.some((k) => q.includes(k))) {
      return res.json({
        category: 'emergency_redirect',
        answer:
          'If this is a medical emergency, please call our 24x7 Emergency Desk immediately at +91 9330186436 or contact your local official emergency ambulance service right away. Do not wait for an online response.',
        disclaimer: 'MediNest AI Assistant does not replace emergency medical services.',
      });
    }

    const clinicalRestriction = ['diagnose', 'diagnosis', 'prescribe', 'which medicine', 'dosage', 'what tablet', 'dose'];
    if (clinicalRestriction.some((k) => q.includes(k))) {
      return res.json({
        category: 'clinical_safety',
        answer:
          'I cannot provide a medical diagnosis, prescribe medicines, or alter prescribed dosages. Please book a consultation with a qualified MediNest doctor from the Find Doctors page for clinical advice.',
        disclaimer: 'Guidance is informational only and never substitutes professional medical care.',
      });
    }

    let hospital = {
      hospitalName: 'MediNest Hospital',
      phone: '+91 9330186436',
      email: 'abhiroopghosh67@gmail.com',
      openingHours: '08:00 AM - 09:00 PM (Emergency 24x7)',
      address: 'MediNest Healthcare Campus, Sector 5, Kolkata, India',
    };
    let departments = [];
    let doctors = [];
    let labTests = [];

    try {
      const db = getDb();
      const [hSnap, dSnap, docSnap, lSnap] = await Promise.all([
        db.collection('hospitalSettings').doc('main').get(),
        db.collection('departments').where('status', '==', 'active').get(),
        db.collection('doctors').where('status', '==', 'active').get(),
        db.collection('labServices').where('enabled', '==', true).get(),
      ]);
      if (hSnap.exists) hospital = { ...hospital, ...hSnap.data() };
      departments = dSnap.docs.map((d) => d.data());
      doctors = docSnap.docs.map((d) => d.data());
      labTests = lSnap.docs.map((d) => d.data());
    } catch {
      // Fallback gracefully to verified defaults when DB isn't connected
    }

    let answer = '';
    if (q.includes('department') || q.includes('specialty') || q.includes('cardiology') || q.includes('neurology')) {
      const names = departments.length > 0 ? departments.map((d) => d.name).join(', ') : 'General Medicine, Cardiology, Pediatrics, Orthopedics, Gynecology, Dermatology';
      answer = `${hospital.hospitalName} offers these active departments: ${names}. Visit the Departments page to browse assigned doctors and operating hours.`;
    } else if (q.includes('doctor') || q.includes('fee') || q.includes('slot') || q.includes('book') || q.includes('appointment')) {
      const docSummary =
        doctors.length > 0
          ? doctors.slice(0, 5).map((d) => `${d.name} (${d.specialization}, Rs. ${d.consultationFee})`).join('; ')
          : 'Visit Find Doctors to view active specialists, fees, and live slots';
      answer = `You can book appointments online after signing in with Google. Slots are generated automatically from each doctor's consultation duration and held for 1 hour. A 50% advance secures your booking, and 100% payment unlocks your live queue position. Active doctors: ${docSummary}.`;
    } else if (q.includes('lab') || q.includes('test') || q.includes('blood') || q.includes('mri') || q.includes('x-ray') || q.includes('report')) {
      const testList = labTests.length > 0 ? labTests.slice(0, 6).map((t) => `${t.name} (Rs. ${t.price})`).join(', ') : 'CBC, Blood Sugar, Lipid Profile, Thyroid, LFT, KFT, ECG, X-Ray, MRI, CT Scan, Ultrasound';
      answer = `Diagnostic tests available include: ${testList}. Signed-in patients can request lab tests and home sample collection directly from their Patient Panel under Laboratory Tests.`;
    } else if (q.includes('bill') || q.includes('payment') || q.includes('refund') || q.includes('cancel')) {
      answer = `Online appointments require a 50% advance (UPI UTR) to confirm and 100% verified payment to enter the live doctor queue. Cancellations made at least 24 hours before the slot qualify for a 90% refund (10% deduction) processed manually within 7-14 business days.`;
    } else if (q.includes('hour') || q.includes('time') || q.includes('address') || q.includes('contact') || q.includes('phone') || q.includes('email')) {
      answer = `${hospital.hospitalName} is located at ${hospital.address}. Working hours: ${hospital.openingHours}. Phone/WhatsApp: ${hospital.phone}. Email: ${hospital.email}.`;
    } else {
      answer = `Welcome to ${hospital.hospitalName}. I can help you discover hospital departments, active doctors, appointment booking steps, laboratory tests, billing rules, and visiting hours (${hospital.openingHours}). For urgent help, call ${hospital.phone}.`;
    }

    return res.json({
      category: 'hospital_info',
      answer,
      disclaimer: 'Informational assistant grounded in verified MediNest hospital records. Consult a doctor for medical advice.',
    });
  } catch (err) {
    return next(err);
  }
});

// ============================================================================
// 2. LABORATORY MANAGEMENT (Catalog, Patient/Doctor Requests, Reports)
// ============================================================================
router.get('/lab/catalog', async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('labServices').get();
    return res.json({ tests: snap.docs.map((d) => d.data()) });
  } catch (err) {
    return next(err);
  }
});

router.get('/lab/bookings', requireAuth, requireRole('patient', 'doctor', 'lab', 'admin'), async (req, res, next) => {
  try {
    const db = getDb();
    let qRef = db.collection('labBookings');
    if (req.user.role === 'patient') {
      qRef = qRef.where('patientId', '==', req.user.patientId);
    } else if (req.user.role === 'doctor') {
      qRef = qRef.where('requestedByDoctorId', '==', req.user.doctorId);
    }
    const snap = await qRef.get();
    const bookings = snap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return res.json({ bookings });
  } catch (err) {
    return next(err);
  }
});

router.post('/lab/bookings', requireAuth, requireRole('patient', 'doctor', 'lab', 'admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      patientId: z.string().min(3).optional(),
      testId: z.string().min(2),
      homeSampleCollection: z.boolean().optional().default(false),
      collectionAddress: z.string().max(300).optional().default(''),
      scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      notes: z.string().max(500).optional().default(''),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();

    const patientId = req.user.role === 'patient' ? req.user.patientId : data.patientId;
    if (!patientId) return res.status(400).json({ error: 'Patient ID is required.' });

    const [patSnap, testSnap] = await Promise.all([
      db.collection('patients').doc(patientId).get(),
      db.collection('labServices').doc(data.testId).get(),
    ]);
    if (!patSnap.exists) return res.status(404).json({ error: 'Patient not found.' });
    if (!testSnap.exists) return res.status(404).json({ error: 'Laboratory test not found.' });

    const patient = patSnap.data();
    const test = testSnap.data();
    const labBookingId = generateRecordId('LBK');
    const now = new Date().toISOString();

    const bookingDoc = {
      labBookingId,
      branchId: 'main-branch',
      patientId,
      patientUid: patient.uid || '',
      patientName: patient.fullName,
      testId: test.labServiceId,
      testName: test.name,
      category: test.category,
      price: test.price,
      homeSampleCollection: data.homeSampleCollection,
      collectionAddress: data.collectionAddress || patient.address || '',
      scheduledDate: data.scheduledDate,
      notes: data.notes,
      requestedByRole: req.user.role,
      requestedByDoctorId: req.user.role === 'doctor' ? req.user.doctorId : '',
      status: 'Requested',
      createdAt: now,
      updatedAt: now,
    };

    await db.collection('labBookings').doc(labBookingId).set(bookingDoc);
    await writeAuditLog({
      userId: req.user.uid,
      userRole: req.user.role,
      action: 'LAB_TEST_REQUESTED',
      recordType: 'labBooking',
      recordId: labBookingId,
      newValue: { testName: test.name, patientId },
    });

    return res.status(201).json({ booking: bookingDoc });
  } catch (err) {
    if (err.name === 'ZodError') return res.status(400).json({ error: 'Invalid laboratory booking payload.' });
    return next(err);
  }
});

router.patch('/lab/bookings/:bookingId/status', requireAuth, requireRole('lab', 'admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.enum(['Requested', 'Scheduled', 'Sample Collected', 'Processing', 'Verification Pending', 'Completed', 'Cancelled']),
    });
    const { status } = schema.parse(req.body);
    const db = getDb();
    const ref = db.collection('labBookings').doc(req.params.bookingId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Lab booking not found.' });

    const now = new Date().toISOString();
    await ref.update({ status, updatedAt: now, updatedBy: req.user.uid });
    return res.json({ ok: true, status });
  } catch (err) {
    return next(err);
  }
});

router.get('/lab/reports', requireAuth, requireRole('patient', 'doctor', 'lab', 'admin'), async (req, res, next) => {
  try {
    const db = getDb();
    let qRef = db.collection('labReports');
    if (req.user.role === 'patient') {
      qRef = qRef.where('patientId', '==', req.user.patientId);
    }
    const snap = await qRef.get();
    let reports = snap.docs.map((d) => d.data());
    if (req.user.role === 'patient') {
      reports = reports.filter((r) => r.verificationStatus === 'Verified');
    }
    reports.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return res.json({ reports });
  } catch (err) {
    return next(err);
  }
});

router.post('/lab/reports', requireAuth, requireRole('lab', 'admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      labBookingId: z.string().min(3),
      summary: z.string().min(3).max(1000),
      observations: z.string().max(2000).optional().default(''),
      reportImageInput: z.string().max(2000).optional().default(''),
      verifyAndPublish: z.boolean().optional().default(true),
    });
    const clean = sanitizePayload({ ...req.body, reportImageInput: undefined });
    const data = schema.parse({ ...clean, reportImageInput: String(req.body?.reportImageInput || '') });

    let reportUrl = '';
    if (data.reportImageInput) {
      reportUrl = parseImgbbOrImageUrl(data.reportImageInput).imageUrl;
    }

    const db = getDb();
    const bkRef = db.collection('labBookings').doc(data.labBookingId);
    const bkSnap = await bkRef.get();
    if (!bkSnap.exists) return res.status(404).json({ error: 'Lab booking not found.' });
    const bk = bkSnap.data();

    const labReportId = generateRecordId('LRP');
    const now = new Date().toISOString();
    const reportDoc = {
      labReportId,
      labBookingId: bk.labBookingId,
      patientId: bk.patientId,
      patientUid: bk.patientUid || '',
      patientName: bk.patientName,
      testName: bk.testName,
      summary: data.summary,
      observations: data.observations,
      reportUrl,
      verificationStatus: data.verifyAndPublish ? 'Verified' : 'Verification Pending',
      uploadedBy: req.user.uid,
      verifiedBy: data.verifyAndPublish ? req.user.uid : '',
      publishedAt: data.verifyAndPublish ? now : '',
      createdAt: now,
    };

    await db.runTransaction(async (tx) => {
      tx.set(db.collection('labReports').doc(labReportId), reportDoc);
      tx.update(bkRef, {
        status: data.verifyAndPublish ? 'Completed' : 'Verification Pending',
        labReportId,
        updatedAt: now,
      });
    });

    if (data.verifyAndPublish && bk.patientUid) {
      await createNotification({
        userUid: bk.patientUid,
        role: 'patient',
        type: 'Report Available',
        title: `Lab Report Published: ${bk.testName}`,
        message: `Your diagnostic report ${labReportId} is now verified and available in Laboratory Reports.`,
        relatedId: labReportId,
      });
    }

    await writeAuditLog({
      userId: req.user.uid,
      userRole: req.user.role,
      action: 'LAB_REPORT_PUBLISHED',
      recordType: 'labReport',
      recordId: labReportId,
      newValue: { testName: bk.testName, verificationStatus: reportDoc.verificationStatus },
    });

    return res.status(201).json({ report: reportDoc });
  } catch (err) {
    return next(err);
  }
});

// ============================================================================
// 3. PHARMACY MANAGEMENT (Inventory, Low Stock, Dispensing Orders)
// ============================================================================
router.get('/pharmacy/inventory', requireAuth, requireRole('pharmacy', 'doctor', 'admin'), async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('pharmacyInventory').get();
    const items = snap.docs.map((d) => d.data()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

router.post('/pharmacy/inventory', requireAuth, requireRole('pharmacy', 'admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(150),
      genericName: z.string().max(150).optional().default(''),
      batchNumber: z.string().max(60).optional().default(''),
      expiryDate: z.string().max(20).optional().default(''),
      unitPrice: z.coerce.number().min(0),
      stockQty: z.coerce.number().int().min(0),
      lowStockThreshold: z.coerce.number().int().min(1).optional().default(20),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();
    const medId = generateRecordId('MED');
    const now = new Date().toISOString();
    const doc = { medId, ...data, createdAt: now, updatedAt: now };
    await db.collection('pharmacyInventory').doc(medId).set(doc);
    return res.status(201).json({ item: doc });
  } catch (err) {
    return next(err);
  }
});

router.patch('/pharmacy/inventory/:medId', requireAuth, requireRole('pharmacy', 'admin'), async (req, res, next) => {
  try {
    const db = getDb();
    const ref = db.collection('pharmacyInventory').doc(req.params.medId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Medicine item not found.' });
    const updates = sanitizePayload(req.body);
    if (updates.stockQty !== undefined) updates.stockQty = Number(updates.stockQty);
    if (updates.unitPrice !== undefined) updates.unitPrice = Number(updates.unitPrice);
    updates.updatedAt = new Date().toISOString();
    await ref.update(updates);
    return res.json({ item: (await ref.get()).data() });
  } catch (err) {
    return next(err);
  }
});

router.get('/pharmacy/orders', requireAuth, requireRole('pharmacy', 'admin'), async (req, res, next) => {
  try {
    const db = getDb();
    const [ordSnap, rxSnap] = await Promise.all([
      db.collection('medicineOrders').get(),
      db.collection('prescriptions').get(),
    ]);
    return res.json({
      orders: ordSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      prescriptions: rxSnap.docs.map((d) => d.data()).filter((p) => p.status !== 'SoftDeleted'),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/pharmacy/orders', requireAuth, requireRole('pharmacy', 'admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      patientId: z.string().min(3),
      prescriptionId: z.string().min(3),
      items: z
        .array(
          z.object({
            medId: z.string().min(2),
            quantity: z.coerce.number().int().positive(),
          })
        )
        .min(1),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();

    const [patSnap, rxSnap] = await Promise.all([
      db.collection('patients').doc(data.patientId).get(),
      db.collection('prescriptions').doc(data.prescriptionId).get(),
    ]);
    if (!patSnap.exists) return res.status(404).json({ error: 'Patient not found.' });
    if (!rxSnap.exists || rxSnap.data().patientId !== data.patientId) {
      return res.status(400).json({ error: 'A valid prescription belonging to this patient is required to dispense medicine.' });
    }

    const orderId = generateRecordId('PHM');
    const now = new Date().toISOString();
    let orderDoc = null;

    await db.runTransaction(async (tx) => {
      let totalAmount = 0;
      const lineItems = [];

      for (const reqItem of data.items) {
        const medRef = db.collection('pharmacyInventory').doc(reqItem.medId);
        const medSnap = await tx.get(medRef);
        if (!medSnap.exists) {
          throw Object.assign(new Error(`Medicine ${reqItem.medId} not found.`), { statusCode: 404 });
        }
        const med = medSnap.data();
        if (Number(med.stockQty) < reqItem.quantity) {
          throw Object.assign(new Error(`Insufficient stock for ${med.name}. Available: ${med.stockQty}`), { statusCode: 409 });
        }
        const lineTotal = Number(med.unitPrice) * reqItem.quantity;
        totalAmount += lineTotal;
        lineItems.push({
          medId: med.medId,
          name: med.name,
          quantity: reqItem.quantity,
          unitPrice: med.unitPrice,
          lineTotal,
        });
        tx.update(medRef, {
          stockQty: Number(med.stockQty) - reqItem.quantity,
          updatedAt: now,
        });
      }

      orderDoc = {
        orderId,
        patientId: data.patientId,
        patientName: patSnap.data().fullName,
        prescriptionId: data.prescriptionId,
        items: lineItems,
        totalAmount,
        status: 'Dispensed',
        dispensedBy: req.user.uid,
        createdAt: now,
      };
      tx.set(db.collection('medicineOrders').doc(orderId), orderDoc);
    });

    await writeAuditLog({
      userId: req.user.uid,
      userRole: req.user.role,
      action: 'PHARMACY_ORDER_DISPENSED',
      recordType: 'medicineOrder',
      recordId: orderId,
      newValue: { prescriptionId: data.prescriptionId, totalAmount: orderDoc.totalAmount },
    });

    return res.status(201).json({ order: orderDoc });
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    return next(err);
  }
});

// ============================================================================
// 4. BILLING DEPARTMENT (Itemized Invoices, Queries, Razorpay Test Mode Verification)
// ============================================================================
router.get('/billing/overview', requireAuth, requireRole('billing', 'admin'), async (req, res, next) => {
  try {
    const db = getDb();
    const [invSnap, paySnap, refSnap, dispSnap] = await Promise.all([
      db.collection('invoices').get(),
      db.collection('payments').get(),
      db.collection('refunds').get(),
      db.collection('billingDisputes').get(),
    ]);
    return res.json({
      invoices: invSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      payments: paySnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      refunds: refSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      disputes: dispSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      razorpayConfigured: Boolean(env.razorpay.enabled && env.razorpay.keyId && env.razorpay.keySecret),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/billing/itemized-invoice', requireAuth, requireRole('billing', 'admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      patientId: z.string().min(3),
      registrationFee: z.coerce.number().min(0).default(0),
      consultationFee: z.coerce.number().min(0).default(0),
      diagnosticCharges: z.coerce.number().min(0).default(0),
      pharmacyCharges: z.coerce.number().min(0).default(0),
      roomCharges: z.coerce.number().min(0).default(0),
      nursingCharges: z.coerce.number().min(0).default(0),
      procedureCharges: z.coerce.number().min(0).default(0),
      otherCharges: z.coerce.number().min(0).default(0),
      notes: z.string().max(400).optional().default(''),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();
    const patSnap = await db.collection('patients').doc(data.patientId).get();
    if (!patSnap.exists) return res.status(404).json({ error: 'Patient not found.' });
    const pat = patSnap.data();

    const total =
      data.registrationFee +
      data.consultationFee +
      data.diagnosticCharges +
      data.pharmacyCharges +
      data.roomCharges +
      data.nursingCharges +
      data.procedureCharges +
      data.otherCharges;

    const invoiceNumber = generateRecordId('INV');
    const now = new Date().toISOString();
    const invoiceDoc = {
      invoiceNumber,
      branchId: 'main-branch',
      type: 'itemized',
      appointmentId: 'HOSPITAL-ITEMIZED',
      patientId: pat.patientId,
      patientUid: pat.uid || '',
      patientNameSnapshot: pat.fullName,
      doctorName: 'Hospital Billing',
      departmentName: 'Billing Department',
      appointmentDate: now.slice(0, 10),
      slotLabel: 'Itemized Bill',
      itemizedBreakdown: data,
      consultationFee: total,
      advancePaid: 0,
      totalPaid: 0,
      remainingAmount: total,
      paymentStatus: 'Unpaid',
      paymentReferences: [],
      createdBy: req.user.uid,
      createdAt: now,
      updatedAt: now,
    };

    await db.collection('invoices').doc(invoiceNumber).set(invoiceDoc);
    return res.status(201).json({ invoice: invoiceDoc });
  } catch (err) {
    return next(err);
  }
});

router.post('/billing/disputes', requireAuth, requireRole('patient', 'billing', 'admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      invoiceNumber: z.string().min(3),
      reason: z.string().min(5).max(1000),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();
    const disputeId = generateRecordId('DSP');
    const now = new Date().toISOString();
    const doc = {
      disputeId,
      patientId: req.user.patientId || '',
      patientUid: req.user.uid,
      ...data,
      status: 'Open',
      resolutionNote: '',
      createdAt: now,
    };
    await db.collection('billingDisputes').doc(disputeId).set(doc);
    return res.status(201).json({ dispute: doc });
  } catch (err) {
    return next(err);
  }
});

router.post('/billing/razorpay/verify', requireAuth, requireRole('patient', 'billing', 'admin'), async (req, res, next) => {
  try {
    if (!env.razorpay.enabled || !env.razorpay.keyId || !env.razorpay.keySecret) {
      return res.status(503).json({
        error: 'Razorpay Test Mode credentials are not configured in backend/.env. Use Manual UPI UTR or Offline Cash/UPI.',
        code: 'RAZORPAY_UNCONFIGURED',
      });
    }
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    const expectedSig = crypto
      .createHmac('sha256', env.razorpay.keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (expectedSig !== razorpay_signature) {
      return res.status(400).json({ error: 'Razorpay payment signature verification failed.' });
    }
    return res.json({ ok: true, verified: true });
  } catch (err) {
    return next(err);
  }
});

// ============================================================================
// 5. NURSING STAFF MODULE (Vitals, Care Tasks, Ward Management)
// ============================================================================
router.get('/nursing/overview', requireAuth, requireRole('nursing', 'doctor', 'admin'), async (req, res, next) => {
  try {
    const db = getDb();
    const [admSnap, bedSnap, vitSnap, taskSnap] = await Promise.all([
      db.collection('admissions').get(),
      db.collection('beds').get(),
      db.collection('nursingVitals').get(),
      db.collection('nursingTasks').get(),
    ]);
    return res.json({
      admissions: admSnap.docs.map((d) => d.data()).sort((a, b) => (b.admittedAt || '').localeCompare(a.admittedAt || '')),
      beds: bedSnap.docs.map((d) => d.data()),
      vitals: vitSnap.docs.map((d) => d.data()).sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || '')),
      tasks: taskSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/nursing/vitals', requireAuth, requireRole('nursing', 'doctor', 'admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      patientId: z.string().min(3),
      bloodPressure: z.string().min(3).max(30),
      heartRate: z.coerce.number().min(20).max(250),
      temperatureF: z.coerce.number().min(85).max(115),
      spo2: z.coerce.number().min(50).max(100),
      notes: z.string().max(1000).optional().default(''),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();
    const vitalId = generateRecordId('VIT');
    const now = new Date().toISOString();
    const doc = {
      vitalId,
      ...data,
      recordedByUid: req.user.uid,
      recordedByRole: req.user.role,
      recordedByEmail: req.user.email,
      timestamp: now,
    };
    await db.collection('nursingVitals').doc(vitalId).set(doc);
    return res.status(201).json({ vital: doc });
  } catch (err) {
    return next(err);
  }
});

router.post('/nursing/tasks', requireAuth, requireRole('nursing', 'doctor', 'admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      patientId: z.string().min(3),
      wardInfo: z.string().max(120).optional().default(''),
      instruction: z.string().min(3).max(500),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();
    const taskId = generateRecordId('TSK');
    const now = new Date().toISOString();
    const doc = {
      taskId,
      ...data,
      status: 'Pending',
      createdByUid: req.user.uid,
      createdByRole: req.user.role,
      createdAt: now,
      updatedAt: now,
    };
    await db.collection('nursingTasks').doc(taskId).set(doc);
    return res.status(201).json({ task: doc });
  } catch (err) {
    return next(err);
  }
});

router.patch('/nursing/tasks/:taskId', requireAuth, requireRole('nursing', 'doctor', 'admin'), async (req, res, next) => {
  try {
    const status = sanitizePayload(req.body?.status || 'Completed');
    const db = getDb();
    await db.collection('nursingTasks').doc(req.params.taskId).update({
      status,
      updatedByUid: req.user.uid,
      updatedAt: new Date().toISOString(),
    });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ============================================================================
// 6. TELECONSULTATION MODULE (Authorized Patient & Doctor Only)
// ============================================================================
router.get('/teleconsultations', requireAuth, requireRole('patient', 'doctor', 'admin'), async (req, res, next) => {
  try {
    const db = getDb();
    let qRef = db.collection('teleconsultations');
    if (req.user.role === 'patient') {
      qRef = qRef.where('patientId', '==', req.user.patientId);
    } else if (req.user.role === 'doctor') {
      qRef = qRef.where('doctorId', '==', req.user.doctorId);
    }
    const snap = await qRef.get();
    return res.json({
      teleconsultations: snap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/teleconsultations', requireAuth, requireRole('patient', 'doctor', 'admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      patientId: z.string().min(3).optional(),
      doctorId: z.string().min(3),
      scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      scheduledTime: z.string().regex(/^\d{2}:\d{2}$/),
      topic: z.string().min(3).max(300),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();
    const patientId = req.user.role === 'patient' ? req.user.patientId : data.patientId;
    if (!patientId) return res.status(400).json({ error: 'Patient ID required.' });

    const [patSnap, docSnap] = await Promise.all([
      db.collection('patients').doc(patientId).get(),
      db.collection('doctors').doc(data.doctorId).get(),
    ]);
    if (!patSnap.exists || !docSnap.exists) return res.status(404).json({ error: 'Patient or Doctor not found.' });

    const teleId = generateRecordId('TEL');
    const roomToken = crypto.randomBytes(6).toString('hex');
    const now = new Date().toISOString();
    const doc = {
      teleId,
      patientId,
      patientUid: patSnap.data().uid || '',
      patientName: patSnap.data().fullName,
      doctorId: data.doctorId,
      doctorUid: docSnap.data().uid || '',
      doctorName: docSnap.data().name,
      scheduledDate: data.scheduledDate,
      scheduledTime: data.scheduledTime,
      topic: data.topic,
      // Private meeting room URL only returned to authorized session participants
      sessionRoomCode: `medinest-${teleId}-${roomToken}`,
      status: 'Scheduled',
      createdAt: now,
    };

    await db.collection('teleconsultations').doc(teleId).set(doc);
    return res.status(201).json({ teleconsultation: doc });
  } catch (err) {
    return next(err);
  }
});

// ============================================================================
// 7. DISCHARGE SUMMARY WORKFLOW
// ============================================================================
router.get('/discharges', requireAuth, requireRole('patient', 'doctor', 'nursing', 'admin'), async (req, res, next) => {
  try {
    const db = getDb();
    let qRef = db.collection('discharges');
    if (req.user.role === 'patient') {
      qRef = qRef.where('patientId', '==', req.user.patientId);
    }
    const snap = await qRef.get();
    return res.json({
      discharges: snap.docs.map((d) => d.data()).sort((a, b) => (b.dischargedAt || '').localeCompare(a.dischargedAt || '')),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/discharges', requireAuth, requireRole('doctor', 'admin'), async (req, res, next) => {
  try {
    const schema = z.object({
      admissionId: z.string().min(3),
      finalDiagnosis: z.string().min(2).max(500),
      treatmentSummary: z.string().min(5).max(2000),
      medicationInstructions: z.string().max(1500).optional().default(''),
      followUpRecommendations: z.string().max(1000).optional().default(''),
      finalBillAmount: z.coerce.number().min(0).optional().default(0),
    });
    const data = schema.parse(sanitizePayload(req.body));
    const db = getDb();
    const admRef = db.collection('admissions').doc(data.admissionId);
    const admSnap = await admRef.get();
    if (!admSnap.exists) return res.status(404).json({ error: 'Admission record not found.' });
    const adm = admSnap.data();

    const patSnap = await db.collection('patients').doc(adm.patientId).get();
    const dischargeId = generateRecordId('DSC');
    const now = new Date().toISOString();

    const dischargeDoc = {
      dischargeId,
      admissionId: adm.admissionId,
      patientId: adm.patientId,
      patientUid: patSnap.exists ? patSnap.data().uid || '' : '',
      patientName: adm.patientName,
      doctorId: adm.doctorId,
      doctorName: adm.doctorName,
      ...data,
      doctorApproved: true,
      approvedByUid: req.user.uid,
      dischargedAt: now,
    };

    await db.runTransaction(async (tx) => {
      tx.set(db.collection('discharges').doc(dischargeId), dischargeDoc);
      tx.update(admRef, { status: 'Discharged', dischargedAt: now, dischargeId });
      if (adm.bedId) {
        tx.update(db.collection('beds').doc(adm.bedId), {
          status: 'Available',
          currentAdmissionId: '',
          updatedAt: now,
        });
      }
    });

    if (dischargeDoc.patientUid) {
      await createNotification({
        userUid: dischargeDoc.patientUid,
        role: 'patient',
        type: 'Discharge Update',
        title: 'Discharge Summary Available',
        message: `Your discharge summary ${dischargeId} has been approved and is ready to download.`,
        relatedId: dischargeId,
      });
    }

    return res.status(201).json({ discharge: dischargeDoc });
  } catch (err) {
    return next(err);
  }
});

export default router;
