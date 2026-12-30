import React, { useState, useEffect, useCallback } from 'react';
import { FiPlus, FiEdit2, FiTrash2, FiToggleLeft, FiToggleRight, FiSave, FiX, FiShuffle, FiEyeOff } from 'react-icons/fi';
import ConfirmDialog from './ConfirmDialog';
import {
  getAllCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  mergeCategory
} from '../../services/productService';

function generateCategorySlug(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export default function AdminCategoryManager({ onChanged }) {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  // Merge state
  const [mergeSource, setMergeSource] = useState(null);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [merging, setMerging] = useState(false);

  const [newCat, setNewCat] = useState({ id: '', name: '', image: '', sortOrder: 0 });
  const [editCat, setEditCat] = useState({ name: '', image: '', sortOrder: 0 });

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getAllCategories();
      setCategories(data);
    } catch (err) {
      setError(err.message || 'Failed to load categories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const notifyChange = async (msg) => {
    if (msg) {
      setNotice(msg);
      setTimeout(() => setNotice(null), 3500);
    }
    await loadCategories();
    if (onChanged) onChanged();
  };

  const handleNewNameChange = (name) => {
    setNewCat((prev) => ({ ...prev, name, id: generateCategorySlug(name) }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (!newCat.name.trim()) throw new Error('Category name is required.');
      if (!newCat.id.trim()) throw new Error('Category slug is required.');
      await createCategory(newCat);
      setShowAddForm(false);
      setNewCat({ id: '', name: '', image: '', sortOrder: 0 });
      await notifyChange('Category created.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (cat) => {
    setEditingId(cat.id);
    setEditCat({ name: cat.name, image: cat.image || '', sortOrder: cat.sortOrder ?? 0 });
    setError(null);
  };

  const handleUpdate = async () => {
    setError(null);
    setSaving(true);
    try {
      if (!editCat.name.trim()) throw new Error('Category name is required.');
      await updateCategory(editingId, editCat);
      setEditingId(null);
      await notifyChange('Category updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (cat) => {
    setError(null);
    try {
      await updateCategory(cat.id, { isActive: !cat.isActive });
      await notifyChange(`"${cat.name}" ${cat.isActive ? 'hidden' : 'activated'}.`);
    } catch (err) {
      setError(err.message || 'Toggle failed.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteCategory(deleteTarget.id);
      setDeleteTarget(null);
      await notifyChange('Category deactivated.');
    } catch (err) {
      setError('Cannot delete category: ' + (err.message || 'Unknown error'));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleMergeSubmit = async () => {
    if (!mergeSource || !mergeTargetId) return;
    setMerging(true);
    setError(null);
    try {
      const moved = await mergeCategory(mergeSource.id, mergeTargetId, true);
      const targetName = categories.find((c) => c.id === mergeTargetId)?.name || mergeTargetId;
      setMergeSource(null);
      setMergeTargetId('');
      await notifyChange(`Moved ${moved} products into "${targetName}" and deactivated "${mergeSource.name}".`);
    } catch (err) {
      setError(err.message || 'Category merge failed.');
    } finally {
      setMerging(false);
    }
  };

  const emptyActiveCategories = categories.filter((c) => c.isActive && (c.productCount || 0) === 0);

  const handleHideAllEmpty = async () => {
    if (emptyActiveCategories.length === 0) return;
    if (!window.confirm(`Hide all ${emptyActiveCategories.length} empty active categories from the public catalog?`)) return;
    setSaving(true);
    setError(null);
    try {
      for (const cat of emptyActiveCategories) {
        await updateCategory(cat.id, { isActive: false });
      }
      await notifyChange(`Hidden ${emptyActiveCategories.length} empty categories.`);
    } catch (err) {
      setError(err.message || 'Failed to hide empty categories.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-brand-gray-900 uppercase tracking-wider">
            Category Management
          </h3>
          <p className="text-xs text-brand-gray-500">
            {categories.length} categories ({categories.filter((c) => c.isActive).length} active
            {emptyActiveCategories.length > 0 && (
              <span className="text-amber-700 font-semibold"> · {emptyActiveCategories.length} empty</span>
            )}
            )
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {emptyActiveCategories.length > 0 && (
            <button
              type="button"
              onClick={handleHideAllEmpty}
              disabled={saving}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold rounded transition-colors cursor-pointer disabled:opacity-50"
            >
              <FiEyeOff className="text-xs" />
              <span>Hide {emptyActiveCategories.length} Empty</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddForm(!showAddForm)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-green-600 hover:bg-brand-green-700 text-white text-xs font-bold rounded transition-colors cursor-pointer shadow-sm"
          >
            <FiPlus className="text-xs" />
            <span>Add Category</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded text-emerald-800 text-xs font-medium">
          {notice}
        </div>
      )}

      {error && (
        <div className="p-2.5 bg-red-50 border border-red-200 rounded text-red-800 text-xs font-medium">
          {error}
        </div>
      )}

      {showAddForm && (
        <form onSubmit={handleCreate} className="bg-brand-gray-50 border border-brand-gray-200 rounded-lg p-4 space-y-3">
          <div className="text-xs font-bold text-brand-gray-900 uppercase tracking-wider">New Category</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-brand-gray-600 mb-1">Name *</label>
              <input
                type="text"
                value={newCat.name}
                onChange={(e) => handleNewNameChange(e.target.value)}
                placeholder="e.g. Anti Viral Medicines"
                className="w-full border border-brand-gray-300 rounded px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:border-brand-green-500"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-brand-gray-600 mb-1">Slug ID</label>
              <input
                type="text"
                value={newCat.id}
                onChange={(e) => setNewCat((prev) => ({ ...prev, id: e.target.value }))}
                placeholder="auto-generated"
                className="w-full border border-brand-gray-300 rounded px-2.5 py-1.5 text-xs font-mono bg-white focus:outline-none focus:border-brand-green-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-brand-gray-600 mb-1">Image URL</label>
              <input
                type="url"
                value={newCat.image}
                onChange={(e) => setNewCat((prev) => ({ ...prev, image: e.target.value }))}
                placeholder="https://..."
                className="w-full border border-brand-gray-300 rounded px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:border-brand-green-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-brand-gray-600 mb-1">Sort Order</label>
              <input
                type="number"
                value={newCat.sortOrder}
                onChange={(e) => setNewCat((prev) => ({ ...prev, sortOrder: parseInt(e.target.value, 10) || 0 }))}
                className="w-full border border-brand-gray-300 rounded px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:border-brand-green-500"
              />
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-1.5 border border-brand-gray-300 text-brand-gray-700 text-xs font-bold rounded cursor-pointer hover:bg-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 bg-brand-green-600 hover:bg-brand-green-700 text-white text-xs font-bold rounded cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Creating...' : 'Create Category'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-brand-gray-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-brand-gray-200 bg-brand-gray-50 text-brand-gray-500 font-bold uppercase text-[10px] tracking-wider">
                <th className="py-2.5 px-3 w-16">Order</th>
                <th className="py-2.5 px-3">Category Name / Image</th>
                <th className="py-2.5 px-3 hidden sm:table-cell">Slug ID</th>
                <th className="py-2.5 px-3 text-center">Products (Active / Inactive)</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-gray-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={6} className="py-3 px-3">
                      <div className="h-4 bg-brand-gray-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : categories.map((cat, index) => (
                <tr key={cat.id} className={`hover:bg-brand-gray-50 transition-colors ${!cat.isActive ? 'opacity-50' : ''}`}>
                  <td className="py-2.5 px-3 text-brand-gray-500 font-mono text-[11px]">
                    {editingId === cat.id ? (
                      <input
                        type="number"
                        value={editCat.sortOrder}
                        onChange={(e) => setEditCat((prev) => ({ ...prev, sortOrder: parseInt(e.target.value, 10) || 0 }))}
                        className="w-14 border border-brand-green-400 rounded px-1.5 py-1 text-xs font-mono"
                      />
                    ) : (
                      cat.sortOrder ?? index
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    {editingId === cat.id ? (
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={editCat.name}
                          onChange={(e) => setEditCat((prev) => ({ ...prev, name: e.target.value }))}
                          className="border border-brand-green-400 rounded px-2 py-1 text-xs font-bold focus:outline-none w-full max-w-xs"
                          placeholder="Category name"
                          autoFocus
                        />
                        <input
                          type="url"
                          value={editCat.image}
                          onChange={(e) => setEditCat((prev) => ({ ...prev, image: e.target.value }))}
                          className="border border-brand-gray-300 rounded px-2 py-1 text-[11px] font-mono focus:outline-none w-full max-w-xs"
                          placeholder="Image URL (https://...)"
                        />
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        {cat.image && (
                          <img src={cat.image} alt="" className="w-6 h-6 rounded object-cover shrink-0" />
                        )}
                        <span className="font-bold text-brand-gray-900">{cat.name}</span>
                        {cat.isActive && (cat.productCount || 0) === 0 && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 uppercase">
                            Empty
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-brand-gray-500 hidden sm:table-cell">
                    {cat.id}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className={`font-mono font-bold text-xs ${cat.productCount > 0 ? 'text-brand-gray-900' : 'text-brand-gray-300'}`}>
                      {cat.productCount ?? 0}
                    </span>
                    {cat.activeCount != null && cat.productCount > 0 && (
                      <span className="block text-[10px] font-mono text-brand-gray-500">
                        <span className="text-emerald-700">{cat.activeCount}</span> / <span className="text-brand-gray-400">{cat.inactiveCount}</span>
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(cat)}
                      className="cursor-pointer"
                    >
                      {cat.isActive ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                          <FiToggleRight className="text-sm" /> Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-brand-gray-500 bg-brand-gray-100 px-2 py-0.5 rounded">
                          <FiToggleLeft className="text-sm" /> Hidden
                        </span>
                      )}
                    </button>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    {editingId === cat.id ? (
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={handleUpdate}
                          disabled={saving}
                          className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer disabled:opacity-50"
                          title="Save"
                        >
                          <FiSave className="text-xs" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="p-1.5 text-brand-gray-500 hover:bg-brand-gray-100 rounded cursor-pointer"
                          title="Cancel"
                        >
                          <FiX className="text-xs" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(cat)}
                          className="p-1.5 text-brand-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                          title="Edit name, image & sort order"
                        >
                          <FiEdit2 className="text-xs" />
                        </button>
                        {cat.productCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setMergeSource(cat);
                              setMergeTargetId('');
                            }}
                            className="p-1.5 text-brand-gray-500 hover:text-purple-600 hover:bg-purple-50 rounded cursor-pointer"
                            title="Merge products into another category"
                          >
                            <FiShuffle className="text-xs" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (cat.productCount > 0) {
                              setError(`Cannot delete "${cat.name}" — it has ${cat.productCount} products assigned. Use Merge or reassign them first.`);
                            } else {
                              setDeleteTarget(cat);
                            }
                          }}
                          className="p-1.5 text-brand-gray-500 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          title="Deactivate"
                        >
                          <FiTrash2 className="text-xs" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Merge Category Modal */}
      {mergeSource && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-brand-gray-950/70">
          <div className="fixed inset-0" onClick={() => !merging && setMergeSource(null)} />
          <div className="relative bg-white border border-brand-gray-300 rounded-xl shadow-xl w-full max-w-md z-10 p-5 space-y-4">
            <h4 className="text-sm font-bold text-brand-gray-900">
              Merge &ldquo;{mergeSource.name}&rdquo; ({mergeSource.productCount} products)
            </h4>
            <p className="text-xs text-brand-gray-600">
              All products and linked inquiries will move to the target category, and <strong>{mergeSource.name}</strong> will be hidden.
            </p>
            <div>
              <label className="block text-[11px] font-bold text-brand-gray-700 mb-1">Target Category</label>
              <select
                value={mergeTargetId}
                onChange={(e) => setMergeTargetId(e.target.value)}
                className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs bg-white"
              >
                <option value="">Select destination category...</option>
                {categories
                  .filter((c) => c.id !== mergeSource.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.productCount})
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMergeSource(null)}
                disabled={merging}
                className="px-3 py-1.5 border border-brand-gray-300 text-xs font-bold rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleMergeSubmit}
                disabled={!mergeTargetId || merging}
                className="px-4 py-1.5 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold rounded cursor-pointer disabled:opacity-50"
              >
                {merging ? 'Merging...' : 'Merge & Hide Source'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Deactivate Category"
        message={`Are you sure you want to deactivate "${deleteTarget?.name}"? It can be reactivated later.`}
        confirmLabel="Deactivate"
        confirmStyle="danger"
        loading={isDeleting}
      />
    </div>
  );
}
