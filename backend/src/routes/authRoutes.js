import express from 'express';
import { z } from 'zod';
import { getDb } from '../config/firebaseAdmin.js';
import { requireAuth } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimiters.js';
import { patientOnboardingSchema } from '../validators/schemas.js';
import { sanitizePayload, generateRecordId } from '../utils/sanitize.js';
import { writeAuditLog, createNotification } from '../services/auditService.js';

const router = express.Router();

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    if (!req.user) {
      return res.json({
        authenticated: true,
        needsOnboarding: true,
        auth: req.auth,
        user: null,
        profile: null,
      });
    }

    const db = getDb();
    let profile = null;
    if (req.user.role === 'patient' && req.user.patientId) {
      const snap = await db.collection('patients').doc(req.user.patientId).get();
      profile = snap.exists ? snap.data() : null;
    } else if (req.user.role === 'doctor' && req.user.doctorId) {
      const snap = await db.collection('doctors').doc(req.user.doctorId).get();
      profile = snap.exists ? snap.data() : null;
    } else if (req.user.role === 'receptionist' && req.user.receptionistId) {
      const snap = await db.collection('receptionists').doc(req.user.receptionistId).get();
      profile = snap.exists ? snap.data() : null;
    } else if (req.user.role === 'admin' && req.user.adminId) {
      const snap = await db.collection('admins').doc(req.user.adminId).get();
      profile = snap.exists ? snap.data() : null;
    } else if (['lab', 'pharmacy', 'billing', 'nursing'].includes(req.user.role) && req.user.staffId) {
      const snap = await db.collection('staff').doc(req.user.staffId).get();
      profile = snap.exists ? snap.data() : null;
    }

    return res.json({
      authenticated: true,
      needsOnboarding: false,
      auth: req.auth,
      user: req.user,
      profile,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * Complete Google Sign-In patient onboarding without creating duplicate Patient records.
 */
router.post('/patient-onboard', authLimiter, requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const uid = req.auth.uid;

    // Prevent role hijack: if user already exists with another role, return existing profile
    const existingUserSnap = await db.collection('users').doc(uid).get();
    if (existingUserSnap.exists) {
      const existingUser = existingUserSnap.data();
      if (existingUser.role !== 'patient') {
        return res.status(403).json({ error: 'Staff accounts cannot onboard as patients.' });
      }
      const patSnap = await db.collection('patients').doc(existingUser.patientId).get();
      return res.json({ user: existingUser, patient: patSnap.data() });
    }

    const clean = sanitizePayload(req.body);
    const data = patientOnboardingSchema.parse(clean);

    // Also ensure same email doesn't already have an active patient record linked to this UID
    const existingPatientByUid = await db
      .collection('patients')
      .where('uid', '==', uid)
      .limit(1)
      .get();

    if (!existingPatientByUid.empty) {
      const pat = existingPatientByUid.docs[0].data();
      const userObj = {
        uid,
        email: req.auth.email,
        role: 'patient',
        patientId: pat.patientId,
        preferredLanguage: pat.preferredLanguage || data.preferredLanguage || 'en',
        status: 'active',
        createdAt: pat.createdAt,
        updatedAt: new Date().toISOString(),
      };
      await db.collection('users').doc(uid).set(userObj, { merge: true });
      return res.json({ user: userObj, patient: pat });
    }

    const patientId = generateRecordId('PAT');
    const qrToken = `MEDINEST:PATIENT:${patientId}`;
    const now = new Date().toISOString();

    const birthYear = Number(String(data.dob).slice(0, 4));
    const computedAge =
      !Number.isNaN(birthYear) && birthYear > 1900
        ? Math.max(0, new Date().getFullYear() - birthYear)
        : 0;

    const patientDoc = {
      patientId,
      uid,
      branchId: 'main-branch',
      fullName: data.fullName,
      googleName: req.auth.name || data.fullName,
      authEmail: req.auth.email || '',
      contactEmail: data.contactEmail || req.auth.email || '',
      mobile: data.mobile,
      dob: data.dob,
      age: computedAge,
      gender: data.gender,
      address: data.address,
      emergencyContact: data.emergencyContact,
      bloodGroup: data.bloodGroup || '',
      allergies: data.allergies || [],
      photoUrl: '',
      qrToken,
      preferredLanguage: data.preferredLanguage || 'en',
      termsAcceptedAt: now,
      privacyAcceptedAt: now,
      registrationSource: 'google_online',
      recordStatus: 'active',
      createdAt: now,
      updatedAt: now,
      createdBy: uid,
      updatedBy: uid,
    };

    const userDoc = {
      uid,
      email: req.auth.email || '',
      role: 'patient',
      patientId,
      preferredLanguage: data.preferredLanguage || 'en',
      status: 'active',
      branchId: 'main-branch',
      createdAt: now,
      updatedAt: now,
    };

    await db.runTransaction(async (tx) => {
      tx.set(db.collection('patients').doc(patientId), patientDoc);
      tx.set(db.collection('users').doc(uid), userDoc);
    });

    await createNotification({
      userUid: uid,
      role: 'patient',
      type: 'Account Created',
      title: 'Welcome to MediNest',
      message: `Your Patient ID ${patientId} and QR Code are ready.`,
      relatedId: patientId,
    });

    await writeAuditLog({
      userId: uid,
      userRole: 'patient',
      action: 'PATIENT_GOOGLE_ONBOARDED',
      recordType: 'patient',
      recordId: patientId,
      newValue: { patientId, fullName: data.fullName },
    });

    return res.status(201).json({ user: userDoc, patient: patientDoc });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Please complete all required onboarding fields and accept policies.' });
    }
    return next(err);
  }
});

router.post('/language', requireAuth, async (req, res, next) => {
  try {
    const schema = z.object({ language: z.enum(['en', 'bn', 'hi']) });
    const { language } = schema.parse(req.body);
    if (!req.user) {
      return res.status(403).json({ error: 'User profile not found.' });
    }
    const db = getDb();
    await db.collection('users').doc(req.user.uid).update({
      preferredLanguage: language,
      updatedAt: new Date().toISOString(),
    });
    if (req.user.role === 'patient' && req.user.patientId) {
      await db.collection('patients').doc(req.user.patientId).update({
        preferredLanguage: language,
        updatedAt: new Date().toISOString(),
      });
    }
    return res.json({ ok: true, language });
  } catch (err) {
    return next(err);
  }
});

export default router;
