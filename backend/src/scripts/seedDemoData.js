import { getAuthAdmin, getDb, getAdminStatus } from '../config/firebaseAdmin.js';
import { generateRecordId } from '../utils/sanitize.js';

/**
 * Seeds clearly labeled demonstration records (`isDemo: true`) across all 8 roles for hackathon/QA review.
 * Usage: npm --prefix backend run seed:demo
 */
async function ensureAuthUser(authAdmin, email, password, displayName) {
  try {
    return await authAdmin.getUserByEmail(email);
  } catch {
    return await authAdmin.createUser({ email, password, displayName });
  }
}

async function seedDemoData() {
  const status = getAdminStatus();
  if (!status.configured) {
    console.error(`Cannot seed demo data: ${status.message}`);
    process.exit(1);
  }

  const authAdmin = getAuthAdmin();
  const db = getDb();
  const now = new Date().toISOString();
  const demoPass = 'MediNestDemo!2026';

  // 1. Sample Doctors
  const deptSnap = await db.collection('departments').limit(2).get();
  const deptDocs = deptSnap.docs.map((d) => d.data());
  const dept1 = deptDocs[0] || { departmentId: 'DEP-GENERAL', name: 'General Medicine' };
  const dept2 = deptDocs[1] || { departmentId: 'DEP-CARDIO', name: 'Cardiology' };

  const docUser = await ensureAuthUser(authAdmin, 'doctor.demo@codary.in', demoPass, 'Dr. Ananya Sen (Demo)');
  const doctorId = 'MN-DOC-DEMO-01';
  await db.collection('doctors').doc(doctorId).set({
    doctorId,
    uid: docUser.uid,
    isDemo: true,
    branchId: 'main-branch',
    name: 'Dr. Ananya Sen',
    email: 'doctor.demo@codary.in',
    mobile: '+91 9330186436',
    qualification: 'MBBS, MD (General Medicine)',
    specialization: 'Internal Medicine',
    departmentId: dept1.departmentId,
    departmentName: dept1.name,
    experienceYears: 11,
    consultationFee: 600,
    bio: 'Demo clinician specializing in primary adult care and chronic disease management.',
    consultationDurationMinutes: 15,
    patientsPerHour: 4,
    availableDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    sessions: [
      { label: 'Morning', start: '10:00', end: '13:00' },
      { label: 'Evening', start: '17:00', end: '20:00' },
    ],
    photoUrl: '',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  });
  await db.collection('users').doc(docUser.uid).set({
    uid: docUser.uid,
    email: 'doctor.demo@codary.in',
    role: 'doctor',
    doctorId,
    status: 'active',
    isDemo: true,
    preferredLanguage: 'en',
    createdAt: now,
  });

  // 2. Sample Receptionist & Lab, Pharmacy, Billing, Nursing Staff
  const recUser = await ensureAuthUser(authAdmin, 'reception.demo@codary.in', demoPass, 'Riya Das (Demo Reception)');
  await db.collection('receptionists').doc('MN-REC-DEMO-01').set({
    receptionistId: 'MN-REC-DEMO-01',
    uid: recUser.uid,
    name: 'Riya Das (Demo)',
    email: 'reception.demo@codary.in',
    mobile: '+91 9330186436',
    shift: 'Day Shift',
    status: 'active',
    isDemo: true,
    createdAt: now,
  });
  await db.collection('users').doc(recUser.uid).set({
    uid: recUser.uid,
    email: 'reception.demo@codary.in',
    role: 'receptionist',
    receptionistId: 'MN-REC-DEMO-01',
    status: 'active',
    isDemo: true,
    createdAt: now,
  });

  const deptRoles = [
    { role: 'lab', email: 'lab.demo@codary.in', name: 'Arjun Roy (Demo Lab Tech)' },
    { role: 'pharmacy', email: 'pharmacy.demo@codary.in', name: 'Meera Nair (Demo Pharmacist)' },
    { role: 'billing', email: 'billing.demo@codary.in', name: 'Suman Bose (Demo Billing)' },
    { role: 'nursing', email: 'nursing.demo@codary.in', name: 'Kavita Paul (Demo Nurse)' },
  ];
  for (const st of deptRoles) {
    const u = await ensureAuthUser(authAdmin, st.email, demoPass, st.name);
    const staffId = `MN-STF-${st.role.toUpperCase()}-DEMO`;
    await db.collection('staff').doc(staffId).set({
      staffId,
      uid: u.uid,
      name: st.name,
      email: st.email,
      mobile: '+91 9330186436',
      role: st.role,
      status: 'active',
      isDemo: true,
      createdAt: now,
    });
    await db.collection('users').doc(u.uid).set({
      uid: u.uid,
      email: st.email,
      role: st.role,
      staffId,
      status: 'active',
      isDemo: true,
      createdAt: now,
    });
  }

  // 3. Sample Demo Patient
  const patUser = await ensureAuthUser(authAdmin, 'patient.demo@codary.in', demoPass, 'Rahul Verma (Demo Patient)');
  const patientId = 'MN-PAT-DEMO-01';
  await db.collection('patients').doc(patientId).set({
    patientId,
    uid: patUser.uid,
    branchId: 'main-branch',
    isDemo: true,
    fullName: 'Rahul Verma (Demo)',
    authEmail: 'patient.demo@codary.in',
    contactEmail: 'patient.demo@codary.in',
    mobile: '+91 9330186436',
    dob: '1992-05-14',
    age: 34,
    gender: 'Male',
    address: 'Sector 5, Salt Lake, Kolkata',
    emergencyContact: '+91 9330186436',
    bloodGroup: 'O+',
    allergies: ['Penicillin'],
    qrToken: `MEDINEST:PATIENT:${patientId}`,
    preferredLanguage: 'en',
    recordStatus: 'active',
    createdAt: now,
    updatedAt: now,
  });
  await db.collection('users').doc(patUser.uid).set({
    uid: patUser.uid,
    email: 'patient.demo@codary.in',
    role: 'patient',
    patientId,
    status: 'active',
    isDemo: true,
    preferredLanguage: 'en',
    createdAt: now,
  });

  // 4. Sample Pharmacy Inventory
  const meds = [
    { medId: 'MN-MED-DEMO-01', name: 'Paracetamol 500mg', genericName: 'Acetaminophen', unitPrice: 25, stockQty: 240, lowStockThreshold: 30 },
    { medId: 'MN-MED-DEMO-02', name: 'Azithromycin 500mg', genericName: 'Azithromycin', unitPrice: 120, stockQty: 14, lowStockThreshold: 20 },
    { medId: 'MN-MED-DEMO-03', name: 'Pantoprazole 40mg', genericName: 'Pantoprazole', unitPrice: 85, stockQty: 150, lowStockThreshold: 25 },
  ];
  for (const m of meds) {
    await db.collection('pharmacyInventory').doc(m.medId).set({ ...m, isDemo: true, createdAt: now, updatedAt: now });
  }

  // 5. Sample Hospital Services
  const svcId = generateRecordId('SVC');
  await db.collection('services').doc(svcId).set({
    serviceId: svcId,
    name: 'Comprehensive Cardiac Checkup (Demo)',
    category: dept2.name,
    description: 'Includes ECG, Lipid Profile, and Specialist Cardiologist review.',
    price: 1800,
    available: true,
    status: 'active',
    isDemo: true,
    createdAt: now,
  });

  console.log('Demo dataset (isDemo: true) seeded successfully across all 8 roles.');
  process.exit(0);
}

seedDemoData().catch((err) => {
  console.error('Demo seed failed:', err.message);
  process.exit(1);
});
