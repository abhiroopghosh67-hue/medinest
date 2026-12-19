import { env } from '../config/env.js';
import { getAuthAdmin, getDb, getAdminStatus } from '../config/firebaseAdmin.js';
import { generateRecordId } from '../utils/sanitize.js';

const TWENTY_FOUR_DEPARTMENTS = [
  { name: 'General Medicine', description: 'Comprehensive outpatient primary care and internal medicine.' },
  { name: 'Cardiology', description: 'Cardiac evaluation, hypertension care, and preventive heart health.' },
  { name: 'Neurology', description: 'Brain, spine, nerve disorders, and stroke follow-up care.' },
  { name: 'Orthopedics', description: 'Bone, joint, spine, and sports injury diagnosis and rehabilitation.' },
  { name: 'Pediatrics', description: 'Infant, child, and adolescent medical consultations and immunizations.' },
  { name: 'Gynecology', description: 'Women healthcare, maternal consultation, and preventive screening.' },
  { name: 'Dermatology', description: 'Skin, hair, and allergy evaluation with clinical treatment plans.' },
  { name: 'ENT', description: 'Ear, nose, throat, sinus, and hearing diagnostics.' },
  { name: 'Ophthalmology', description: 'Comprehensive eye exams, vision care, and retinal screening.' },
  { name: 'Dental Department', description: 'Oral surgery, preventive dentistry, and restorative dental care.' },
  { name: 'General Surgery', description: 'Elective and emergency surgical consultations and post-op care.' },
  { name: 'Neurosurgery', description: 'Surgical management of cranial and spinal neurological conditions.' },
  { name: 'Oncology', description: 'Cancer screening, medical oncology consultation, and follow-up.' },
  { name: 'Gastroenterology', description: 'Digestive, liver, and gastrointestinal tract evaluation.' },
  { name: 'Urology', description: 'Urinary tract and kidney stone clinical care.' },
  { name: 'Nephrology', description: 'Kidney function management and dialysis coordination.' },
  { name: 'Pulmonology', description: 'Respiratory care, asthma, COPD, and pulmonary diagnostics.' },
  { name: 'Psychiatry', description: 'Mental health counseling, behavioral care, and clinical evaluation.' },
  { name: 'Emergency Medicine', description: '24x7 acute trauma triage and emergency stabilization.' },
  { name: 'Radiology', description: 'X-Ray, Ultrasound, CT Scan, and MRI diagnostic imaging.' },
  { name: 'Pathology', description: 'Clinical blood, urine, and tissue diagnostic testing.' },
  { name: 'Physiotherapy', description: 'Physical rehabilitation, mobility recovery, and pain therapy.' },
  { name: 'Intensive Care Unit (ICU)', description: 'Continuous critical monitoring and life-support care.' },
  { name: 'Critical Care Unit (CCU)', description: 'Specialized cardiac intensive care and telemetry.' },
];

const TWELVE_LAB_TESTS = [
  { name: 'Complete Blood Count (CBC)', category: 'Pathology', price: 350, turnaroundTime: '6 hours' },
  { name: 'Blood Sugar (Fasting / PP)', category: 'Pathology', price: 180, turnaroundTime: '4 hours' },
  { name: 'Lipid Profile', category: 'Pathology', price: 650, turnaroundTime: '12 hours' },
  { name: 'Thyroid Function Test (TFT)', category: 'Pathology', price: 750, turnaroundTime: '12 hours' },
  { name: 'Liver Function Test (LFT)', category: 'Pathology', price: 600, turnaroundTime: '12 hours' },
  { name: 'Kidney Function Test (KFT)', category: 'Pathology', price: 600, turnaroundTime: '12 hours' },
  { name: 'Urine Routine & Microscopy', category: 'Pathology', price: 200, turnaroundTime: '4 hours' },
  { name: 'ECG (12-Lead)', category: 'Cardiology Diagnostics', price: 300, turnaroundTime: '1 hour' },
  { name: 'Digital X-Ray', category: 'Radiology', price: 500, turnaroundTime: '2 hours' },
  { name: 'MRI Scan', category: 'Radiology', price: 4500, turnaroundTime: '24 hours' },
  { name: 'CT Scan', category: 'Radiology', price: 3200, turnaroundTime: '12 hours' },
  { name: 'Ultrasound (USG)', category: 'Radiology', price: 1200, turnaroundTime: '4 hours' },
];

/**
 * Bootstrap the Main Admin account, 24 departments, and 12 standard laboratory tests.
 */
async function seedMainAdmin() {
  const status = getAdminStatus();
  if (!status.configured) {
    console.error(`Cannot seed Main Admin: ${status.message}`);
    process.exit(1);
  }
  if (!env.mainAdmin.email || !env.mainAdmin.password) {
    console.error('Set MAIN_ADMIN_EMAIL and MAIN_ADMIN_PASSWORD in backend/.env first.');
    process.exit(1);
  }

  const authAdmin = getAuthAdmin();
  const db = getDb();

  let userRecord;
  try {
    userRecord = await authAdmin.getUserByEmail(env.mainAdmin.email);
  } catch {
    userRecord = await authAdmin.createUser({
      email: env.mainAdmin.email,
      password: env.mainAdmin.password,
      displayName: env.mainAdmin.name,
    });
  }

  const adminId = generateRecordId('ADM');
  const now = new Date().toISOString();

  await db.collection('admins').doc(adminId).set({
    adminId,
    uid: userRecord.uid,
    branchId: 'main-branch',
    name: env.mainAdmin.name,
    email: env.mainAdmin.email,
    isMainAdmin: true,
    permissions: ['all'],
    status: 'active',
    createdAt: now,
  });

  await db.collection('users').doc(userRecord.uid).set({
    uid: userRecord.uid,
    email: env.mainAdmin.email,
    role: 'admin',
    adminId,
    isMainAdmin: true,
    permissions: ['all'],
    status: 'active',
    preferredLanguage: 'en',
    branchId: 'main-branch',
    createdAt: now,
    updatedAt: now,
  });

  const deptSnap = await db.collection('departments').limit(1).get();
  if (deptSnap.empty) {
    for (const d of TWENTY_FOUR_DEPARTMENTS) {
      const departmentId = generateRecordId('DEP');
      await db.collection('departments').doc(departmentId).set({
        departmentId,
        branchId: 'main-branch',
        ...d,
        departmentHead: 'To be assigned',
        operatingHours: '09:00 AM - 08:00 PM',
        contact: '+91 9330186436',
        imageUrl: '',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  const labSnap = await db.collection('labServices').limit(1).get();
  if (labSnap.empty) {
    for (const t of TWELVE_LAB_TESTS) {
      const labServiceId = generateRecordId('LAB');
      await db.collection('labServices').doc(labServiceId).set({
        labServiceId,
        branchId: 'main-branch',
        ...t,
        enabled: true,
        createdAt: now,
      });
    }
  }

  const bedSnap = await db.collection('beds').limit(1).get();
  if (bedSnap.empty) {
    const categories = ['General Ward', 'Private Room', 'Semi-Private Room', 'ICU', 'CCU', 'Emergency Beds'];
    for (const wardName of categories) {
      for (let i = 1; i <= 2; i += 1) {
        const bedId = generateRecordId('BED');
        await db.collection('beds').doc(bedId).set({
          bedId,
          wardName,
          bedNumber: `${wardName.slice(0, 3).toUpperCase()}-0${i}`,
          status: 'Available',
          currentAdmissionId: '',
          createdAt: now,
        });
      }
    }
  }

  console.log(`Main Admin & 24 departments provisioned: ${env.mainAdmin.email} (UID: ${userRecord.uid})`);
  process.exit(0);
}

seedMainAdmin().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
