import React, { useEffect, useState } from 'react';
import { Image, Edit3, Trash2, Eye, EyeOff, Plus, Lock, Check } from 'lucide-react';
import { api, getApiError } from '../services/api.js';
import { parseImgbbInput } from '../services/imgbbParser.js';
import { useApp } from '../contexts/AppContext.jsx';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { EmptyState, TableSkeleton } from './Skeletons.jsx';

/**
 * Reusable IMGBB Embed & Media Registry Manager for Admin & Receptionist panels.
 * Safely extracts HTTPS image URLs from IMGBB HTML embed, IMGBB BBCode, or Direct URLs.
 * Supports Edit, Rename, Enable/Disable, and Soft-Delete.
 */
export function ImgbbMediaManager({ onSelectAsset = null, compact = false }) {
  const { notify, hospitalSettings } = useApp();
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('general');
  const [rawInput, setRawInput] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const preview = rawInput.trim() ? parseImgbbInput(rawInput) : null;

  const loadAssets = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/media');
      setAssets(data.assets || []);
    } catch (err) {
      notify(getApiError(err, 'Failed to load media library.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAssets();
  }, []);

  const resetForm = () => {
    setTitle('');
    setCategory('general');
    setRawInput('');
    setEditingId(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      notify('Please enter an asset title.', 'error');
      return;
    }
    if (!preview?.valid) {
      notify(preview?.error || 'Provide a valid IMGBB embed code or HTTPS image URL.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await api.put(`/media/${editingId}`, { title, category, rawInput });
        notify('Media asset updated.', 'success');
      } else {
        await api.post('/media', { title, category, rawInput, enabled: true });
        notify('IMGBB / image asset saved.', 'success');
      }
      resetForm();
      await loadAssets();
    } catch (err) {
      notify(getApiError(err, 'Failed to save media asset.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (asset) => {
    try {
      await api.put(`/media/${asset.assetId}`, { enabled: !asset.enabled });
      notify(`Asset ${asset.enabled ? 'disabled' : 'enabled'}.`, 'success');
      await loadAssets();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/media/${deleteTarget.assetId}`);
      notify('Media asset removed.', 'success');
      setDeleteTarget(null);
      await loadAssets();
    } catch (err) {
      notify(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="card-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <div>
            <h3 className="text-base font-bold text-ink">
              {editingId ? 'Edit / Rename Media Asset' : 'Add IMGBB Embed or Image URL'}
            </h3>
            <p className="text-xs text-ink-muted">
              Paste IMGBB HTML embed code, IMGBB BBCode, or a direct HTTPS image URL. Raw HTML is never executed.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink-muted">
            <Lock className="h-3.5 w-3.5" />
            <span>
              Direct Storage Upload:{' '}
              {hospitalSettings.storageConfigured ? 'Configured' : 'Disabled (Firebase Storage not activated)'}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Asset Name / Label</label>
            <input
              type="text"
              className="input-field"
              placeholder="e.g., Dr. Sharma Portrait or Cardiology Banner"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink">Category</label>
            <select className="input-field" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="general">General</option>
              <option value="doctor">Doctor Photo</option>
              <option value="department">Department Image</option>
              <option value="service">Service Image</option>
              <option value="banner">Website Banner</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-ink">
              IMGBB HTML Embed Code / BBCode / HTTPS URL
            </label>
            <textarea
              rows={3}
              className="input-field font-mono text-xs"
              placeholder='<a href="https://ibb.co/..."><img src="https://i.ibb.co/..." alt="image" border="0"></a>  OR  [img]https://i.ibb.co/...[/img]'
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              required
            />
            {preview ? (
              preview.valid ? (
                <div className="mt-2 flex items-center gap-3 rounded-lg border border-mint-strong bg-mint/60 p-2.5">
                  <img
                    src={preview.imageUrl}
                    alt="Safe preview"
                    className="h-14 w-14 rounded-md border border-line object-cover"
                  />
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="font-semibold text-primary-deep">
                      Verified ({preview.sourceType.replace('_', ' ').toUpperCase()})
                    </p>
                    <p className="truncate text-ink-muted">{preview.imageUrl}</p>
                  </div>
                </div>
              ) : (
                <p className="mt-1.5 text-xs font-medium text-danger">{preview.error}</p>
              )
            ) : null}
          </div>
          <div className="flex items-center gap-3 md:col-span-2">
            <button type="submit" disabled={saving} className="btn-primary">
              <Plus className="h-4 w-4" />
              {saving ? 'Saving...' : editingId ? 'Update Asset' : 'Save Image Asset'}
            </button>
            {editingId ? (
              <button type="button" onClick={resetForm} className="btn-secondary">
                Cancel Edit
              </button>
            ) : null}
          </div>
        </form>
      </div>

      {loading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : assets.length === 0 ? (
        <EmptyState
          title="No media assets yet"
          description="Paste an IMGBB HTML embed code, BBCode, or HTTPS URL above to store and reuse hospital photos."
        />
      ) : (
        <div className={`grid gap-4 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
          {assets.map((asset) => (
            <div
              key={asset.assetId}
              className={`card-surface flex flex-col overflow-hidden ${!asset.enabled ? 'opacity-65' : ''}`}
            >
              <div className="relative h-40 bg-canvas">
                <img
                  src={asset.imageUrl}
                  alt={asset.title}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
                <span className="absolute left-2.5 top-2.5 rounded-md bg-ink/80 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {asset.category}
                </span>
                {!asset.enabled ? (
                  <span className="absolute right-2.5 top-2.5 rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                    Disabled
                  </span>
                ) : null}
              </div>
              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <h4 className="truncate text-sm font-bold text-ink">{asset.title}</h4>
                  <p className="mt-1 truncate text-xs text-ink-muted">{asset.imageUrl}</p>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  {onSelectAsset ? (
                    <button
                      type="button"
                      onClick={() => onSelectAsset(asset.imageUrl)}
                      className="btn-primary px-2.5 py-1.5 text-xs"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Use Image
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(asset.assetId);
                      setTitle(asset.title);
                      setCategory(asset.category);
                      setRawInput(asset.imageUrl);
                    }}
                    className="btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleEnabled(asset)}
                    className="btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    {asset.enabled ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    {asset.enabled ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(asset)}
                    className="btn-secondary px-2.5 py-1.5 text-xs text-danger hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Media Asset"
        message={`Remove "${deleteTarget?.title}" from the active media library?`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
