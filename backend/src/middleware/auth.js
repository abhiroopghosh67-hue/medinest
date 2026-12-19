import { getAuthAdmin, getDb } from '../config/firebaseAdmin.js';

/**
 * Verify Firebase ID token and hydrate authoritative role/permissions from Firestore `users/{uid}`.
 * Never trusts role claims sent by the client.
 */
export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication token is required.' });
    }

    const token = authHeader.slice(7).trim();
    const decoded = await getAuthAdmin().verifyIdToken(token, true);
    const db = getDb();
    let userSnap = await db.collection('users').doc(decoded.uid).get();

    // Auto-bootstrap configured Main Admin UID if not yet written to Firestore
    if (!userSnap.exists && decoded.uid === 'WNgUy2JHXkTP0zVOOU5hxJVD4RD3') {
      const now = new Date().toISOString();
      const adminId = 'MN-ADM-MAIN-01';
      await db.collection('admins').doc(adminId).set({
        adminId,
        uid: decoded.uid,
        branchId: 'main-branch',
        name: 'MediNest Main Admin',
        email: decoded.email || 'arghadeepg619@gmail.com',
        isMainAdmin: true,
        permissions: ['all'],
        status: 'active',
        createdAt: now,
      });
      await db.collection('users').doc(decoded.uid).set({
        uid: decoded.uid,
        email: decoded.email || 'arghadeepg619@gmail.com',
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
      userSnap = await db.collection('users').doc(decoded.uid).get();
    }

    if (!userSnap.exists) {
      req.auth = { uid: decoded.uid, email: decoded.email || '', name: decoded.name || '' };
      req.user = null;
      return next();
    }

    const userData = userSnap.data();
    if (userData.status !== 'active') {
      return res.status(403).json({ error: 'Your account is currently disabled or suspended.' });
    }

    req.auth = { uid: decoded.uid, email: decoded.email || '', name: decoded.name || '' };
    req.user = {
      uid: decoded.uid,
      ...userData,
    };
    return next();
  } catch (err) {
    if (err.statusCode === 503) {
      return res.status(503).json({ error: err.message, code: err.code });
    }
    return res.status(401).json({ error: 'Invalid or expired authentication session.' });
  }
}

export function requireRegisteredUser(req, res, next) {
  if (!req.user) {
    return res.status(403).json({ error: 'Account registration is incomplete.' });
  }
  return next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(403).json({ error: 'Authenticated profile required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to access this resource.' });
    }
    return next();
  };
}

export function requireAdminPermission(permission) {
  return (req, res, next) => {
    if (!req.user || req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required.' });
    }
    if (req.user.isMainAdmin === true) {
      return next();
    }
    const perms = Array.isArray(req.user.permissions) ? req.user.permissions : [];
    if (!perms.includes(permission)) {
      return res.status(403).json({
        error: `Restricted Admin permission '${permission}' is required for this action.`,
      });
    }
    return next();
  };
}
