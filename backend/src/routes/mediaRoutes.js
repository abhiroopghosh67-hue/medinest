import express from 'express';
import { getDb } from '../config/firebaseAdmin.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { mediaAssetSchema } from '../validators/schemas.js';
import { sanitizePayload, parseImgbbOrImageUrl, generateRecordId } from '../utils/sanitize.js';
import { writeAuditLog } from '../services/auditService.js';

const router = express.Router();

router.use(requireAuth, requireRole('admin', 'receptionist'));

router.get('/', async (req, res, next) => {
  try {
    const db = getDb();
    const snap = await db.collection('mediaAssets').get();
    const assets = snap.docs
      .map((d) => d.data())
      .filter((a) => a.recordStatus !== 'deleted')
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return res.json({ assets });
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const clean = sanitizePayload({ title: req.body?.title, category: req.body?.category, enabled: req.body?.enabled });
    const parsed = mediaAssetSchema.parse({
      ...clean,
      rawInput: String(req.body?.rawInput || ''),
    });

    const { imageUrl, sourceType } = parseImgbbOrImageUrl(parsed.rawInput);
    const db = getDb();
    const assetId = generateRecordId('MED');
    const now = new Date().toISOString();

    const doc = {
      assetId,
      branchId: 'main-branch',
      title: parsed.title,
      category: parsed.category,
      sourceType,
      imageUrl,
      enabled: parsed.enabled,
      recordStatus: 'active',
      uploadedBy: req.user.uid,
      uploadedByRole: req.user.role,
      createdAt: now,
      updatedAt: now,
    };

    await db.collection('mediaAssets').doc(assetId).set(doc);
    await writeAuditLog({
      userId: req.user.uid,
      userRole: req.user.role,
      action: 'MEDIA_ASSET_CREATED',
      recordType: 'mediaAsset',
      recordId: assetId,
      newValue: { title: doc.title, sourceType, imageUrl },
    });

    return res.status(201).json({ asset: doc });
  } catch (err) {
    if (err.name === 'ZodError' || err.message.includes('Invalid image') || err.message.includes('HTTPS')) {
      return res.status(400).json({ error: err.message });
    }
    return next(err);
  }
});

router.put('/:assetId', async (req, res, next) => {
  try {
    const { assetId } = req.params;
    const db = getDb();
    const ref = db.collection('mediaAssets').doc(assetId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Media asset not found.' });

    const prev = snap.data();
    const updates = { updatedAt: new Date().toISOString() };
    if (typeof req.body?.title === 'string' && req.body.title.trim()) {
      updates.title = sanitizePayload(req.body.title.trim());
    }
    if (typeof req.body?.category === 'string') {
      updates.category = sanitizePayload(req.body.category);
    }
    if (typeof req.body?.enabled === 'boolean') {
      updates.enabled = req.body.enabled;
    }
    if (typeof req.body?.rawInput === 'string' && req.body.rawInput.trim()) {
      const { imageUrl, sourceType } = parseImgbbOrImageUrl(req.body.rawInput);
      updates.imageUrl = imageUrl;
      updates.sourceType = sourceType;
    }

    await ref.update(updates);
    await writeAuditLog({
      userId: req.user.uid,
      userRole: req.user.role,
      action: 'MEDIA_ASSET_UPDATED',
      recordType: 'mediaAsset',
      recordId: assetId,
      previousValue: { title: prev.title, enabled: prev.enabled },
      newValue: updates,
    });

    return res.json({ asset: (await ref.get()).data() });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

router.delete('/:assetId', async (req, res, next) => {
  try {
    const { assetId } = req.params;
    const db = getDb();
    const ref = db.collection('mediaAssets').doc(assetId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Media asset not found.' });

    await ref.update({
      recordStatus: 'deleted',
      enabled: false,
      deletedAt: new Date().toISOString(),
      deletedBy: req.user.uid,
    });

    await writeAuditLog({
      userId: req.user.uid,
      userRole: req.user.role,
      action: 'MEDIA_ASSET_DELETED',
      recordType: 'mediaAsset',
      recordId: assetId,
    });

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

export default router;
