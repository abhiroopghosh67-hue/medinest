import { getDb } from '../config/firebaseAdmin.js';
import { generateRecordId } from '../utils/sanitize.js';

export async function writeAuditLog({
  userId,
  userRole,
  action,
  recordType,
  recordId,
  previousValue = null,
  newValue = null,
  branchId = 'main-branch',
}) {
  const db = getDb();
  const auditId = generateRecordId('AUD');
  const now = new Date().toISOString();
  await db.collection('auditLogs').doc(auditId).set({
    auditId,
    branchId,
    userId,
    userRole,
    action,
    recordType,
    recordId,
    previousValue,
    newValue,
    timestamp: now,
    createdAt: now,
  });
  return auditId;
}

export async function writeReceptionistActivity({
  receptionistId,
  receptionistName = '',
  action,
  patientId = '',
  appointmentId = '',
  result = 'Success',
  branchId = 'main-branch',
}) {
  const db = getDb();
  const activityId = generateRecordId('ACT');
  const now = new Date().toISOString();
  await db.collection('receptionistActivity').doc(activityId).set({
    activityId,
    branchId,
    receptionistId,
    receptionistName,
    action,
    patientId,
    appointmentId,
    result,
    date: now.slice(0, 10),
    time: now.slice(11, 19),
    timestamp: now,
  });
  return activityId;
}

export async function createNotification({
  userUid,
  role = 'patient',
  type,
  title,
  message,
  channel = 'in_app',
  relatedId = '',
  branchId = 'main-branch',
}) {
  if (!userUid) return null;
  const db = getDb();
  const notificationId = generateRecordId('NTF');
  const nowMs = Date.now();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  await db.collection('notifications').doc(notificationId).set({
    notificationId,
    branchId,
    userUid,
    role,
    type,
    title,
    message,
    channel,
    relatedId,
    isRead: false,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + thirtyDaysMs).toISOString(),
    expiresAtMs: nowMs + thirtyDaysMs,
  });
  return notificationId;
}
