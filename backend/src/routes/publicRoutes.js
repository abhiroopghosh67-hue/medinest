import express from 'express';
import { z } from 'zod';
import { getDb, getAdminStatus } from '../config/firebaseAdmin.js';
import { publicFormLimiter } from '../middleware/rateLimiters.js';
import { sanitizePayload, generateRecordId } from '../utils/sanitize.js';
import { generateDailySlots, calculatePatientsPerHour } from '../utils/slotEngine.js';

const router = express.Router();

const DEFAULT_HOSPITAL_SETTINGS = {
  hospitalName: 'MediNest Hospital',
  tagline: 'Care that feels like home',
  address: 'MediNest Healthcare Campus, Sector 5, Kolkata, India',
  phone: '+91 9330186436',
  emergencyPhone: '+91 9330186436',
  ambulancePhone: '+91 9330186436',
  email: 'abhiroopghosh67@gmail.com',
  whatsappNumber: '919330186436',
  workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  openingHours: '08:00 AM - 09:00 PM (Emergency 24x7)',
  googleMapsEmbedUrl: 'https://maps.google.com/maps?q=Kolkata&t=&z=13&ie=UTF8&iwloc=&output=embed',
  upiId: 'arghade4102h@slc',
  upiName: 'MediNest Hospital',
  upiQrUrl: '',
  paymentInstructions:
    'Pay 50% advance via UPI to reserve your appointment slot, then submit the 12-digit UTR reference number. Remaining 50% must be paid and verified to unlock your live queue position.',
  razorpayEnabled: false,
  storageConfigured: false,
};

const DEFAULT_WEBSITE_SETTINGS = {
  heroTitle: 'Structured Healthcare Delivery for Every Patient',
  heroSubtitle:
    'Book verified specialist appointments, track your live consultation queue, and access digital prescriptions and invoices in one secure platform.',
  heroImageUrl: '',
  aboutText:
    'MediNest connects patients, doctors, and hospital reception desks on one transparent platform. Every appointment, payment, queue token, and prescription follows verified clinical workflows.',
  mission: 'Deliver accessible, transparent, and timely outpatient and inpatient care without administrative friction.',
  vision: 'One Patient. One Platform. Complete Healthcare Management.',
  maintenanceMode: false,
  maintenanceMessage:
    'MediNest online booking is temporarily undergoing scheduled maintenance. Emergency services remain operational.',
  enabledLanguages: ['en', 'bn', 'hi'],
  emergencyInstructions:
    'For life-threatening emergencies, call our 24x7 emergency desk immediately or arrive directly at the Ground Floor Emergency Trauma Bay.',
};

router.get('/health', (req, res) => {
  res.json({
    ok: true,
    service: 'medinest-backend',
    timestamp: new Date().toISOString(),
    firebaseAdmin: getAdminStatus(),
  });
});

router.get('/bootstrap', async (req, res, next) => {
  try {
    const db = getDb();
    const [hospSnap, webSnap, deptSnap, docSnap, svcSnap, labSnap] = await Promise.all([
      db.collection('hospitalSettings').doc('main').get(),
      db.collection('websiteSettings').doc('main').get(),
      db.collection('departments').where('status', '==', 'active').get(),
      db.collection('doctors').where('status', '==', 'active').get(),
      db.collection('services').where('status', '==', 'active').get(),
      db.collection('labServices').where('enabled', '==', true).get(),
    ]);

    const hospitalSettings = hospSnap.exists
      ? { ...DEFAULT_HOSPITAL_SETTINGS, ...hospSnap.data() }
      : DEFAULT_HOSPITAL_SETTINGS;
    const websiteSettings = webSnap.exists
      ? { ...DEFAULT_WEBSITE_SETTINGS, ...webSnap.data() }
      : DEFAULT_WEBSITE_SETTINGS;

    const departments = deptSnap.docs.map((d) => d.data());
    const doctors = docSnap.docs.map((d) => {
      const data = d.data();
      // Public doctor projection (excludes personal phone/private staff notes)
      return {
        doctorId: data.doctorId,
        name: data.name,
        photoUrl: data.photoUrl || '',
        qualification: data.qualification,
        specialization: data.specialization,
        departmentId: data.departmentId,
        departmentName: data.departmentName || '',
        experienceYears: data.experienceYears,
        consultationFee: data.consultationFee,
        bio: data.bio || '',
        availableDays: data.availableDays || [],
        sessions: data.sessions || [],
        consultationDurationMinutes: data.consultationDurationMinutes || 15,
        patientsPerHour: calculatePatientsPerHour(data.consultationDurationMinutes || 15),
        status: data.status,
      };
    });
    const services = svcSnap.docs.map((d) => d.data());
    const labServices = labSnap.docs.map((d) => d.data());

    res.json({
      hospitalSettings,
      websiteSettings,
      departments,
      doctors,
      services,
      labServices,
    });
  } catch (err) {
    if (err.code === 'FIREBASE_ADMIN_UNCONFIGURED') {
      return res.json({
        hospitalSettings: DEFAULT_HOSPITAL_SETTINGS,
        websiteSettings: DEFAULT_WEBSITE_SETTINGS,
        departments: [],
        doctors: [],
        services: [],
        labServices: [],
        backendNotice: err.message,
      });
    }
    return next(err);
  }
});

router.get('/doctors/:doctorId/slots', async (req, res, next) => {
  try {
    const { doctorId } = req.params;
    const date = String(req.query.date || new Date().toISOString().slice(0, 10));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'Invalid date parameter. Use YYYY-MM-DD.' });
    }

    const db = getDb();
    const docSnap = await db.collection('doctors').doc(doctorId).get();
    if (!docSnap.exists) {
      return res.status(404).json({ error: 'Doctor not found.' });
    }
    const doctor = docSnap.data();

    const [leavesSnap, availSnap, aptSnap] = await Promise.all([
      db
        .collection('leaveRequests')
        .where('doctorId', '==', doctorId)
        .where('leaveDate', '==', date)
        .where('status', '==', 'Approved')
        .get(),
      db.collection('doctorAvailability').where('doctorId', '==', doctorId).where('date', '==', date).get(),
      db.collection('appointments').where('doctorId', '==', doctorId).where('date', '==', date).get(),
    ]);

    const approvedLeaves = leavesSnap.docs.map((d) => d.data());
    const blockedDates = availSnap.docs.some((d) => d.data().isBlockedDate) ? [date] : [];
    const existingAppointments = aptSnap.docs.map((d) => d.data());

    const result = generateDailySlots({
      date,
      workingDays: doctor.availableDays,
      sessions: doctor.sessions,
      consultationDurationMinutes: doctor.consultationDurationMinutes,
      approvedLeaves,
      blockedDates,
      existingAppointments,
    });

    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

const contactSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().min(6).max(20).optional().default(''),
  subject: z.string().min(2).max(160),
  message: z.string().min(5).max(2000),
});

router.post('/contact', publicFormLimiter, async (req, res, next) => {
  try {
    const clean = sanitizePayload(req.body);
    const parsed = contactSchema.parse(clean);
    const db = getDb();
    const id = generateRecordId('CNT');
    await db.collection('contactMessages').doc(id).set({
      contactId: id,
      ...parsed,
      status: 'New',
      createdAt: new Date().toISOString(),
    });
    return res.status(201).json({ ok: true, contactId: id, message: 'Message submitted successfully.' });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Please complete all required contact fields accurately.' });
    }
    return next(err);
  }
});

const emergencySchema = z.object({
  patientName: z.string().min(2).max(120),
  phone: z.string().min(8).max(20),
  location: z.string().min(3).max(300),
  notes: z.string().max(500).optional().default(''),
});

router.post('/emergency-callback', publicFormLimiter, async (req, res, next) => {
  try {
    const clean = sanitizePayload(req.body);
    const parsed = emergencySchema.parse(clean);
    const db = getDb();
    const requestId = generateRecordId('EMG');
    await db.collection('emergencyRequests').doc(requestId).set({
      requestId,
      ...parsed,
      status: 'Logged',
      createdAt: new Date().toISOString(),
    });
    return res.status(201).json({
      ok: true,
      requestId,
      message: 'Emergency callback request logged. For immediate help, call our emergency phone directly.',
    });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Invalid emergency request details.' });
    }
    return next(err);
  }
});

export default router;
