import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FiSearch,
  FiEdit2,
  FiTrash2,
  FiToggleLeft,
  FiToggleRight,
  FiPlus,
  FiChevronLeft,
  FiChevronRight,
  FiDownload,
  FiUpload,
  FiX,
  FiPackage,
  FiCopy,
  FiArrowUp,
  FiArrowDown,
  FiCheckSquare,
  FiLoader
} from 'react-icons/fi';
import ConfirmDialog from './ConfirmDialog';
import BulkProductImportModal from './BulkProductImportModal';
import { exportProductsToCsv } from '../../utils/productCsv';
import {
  getAdminProductsPaginated,
  fetchAllAdminProductsForExport,
  toggleProductActive,
  deleteProduct,
  hardDeleteProduct,
  duplicateProduct,
  bulkUpdateProducts,
  bulkHardDeleteProducts
} from '../../services/adminService';

const ISSUE_FILTERS = [
  { id: 'all', label: 'All Data' },
  { id: 'missing_image', label: 'No Image' },
  { id: 'zero_price', label: 'Price = 0' },
  { id: 'missing_salt', label: 'No Salt' },
  { id: 'missing_moq', label: 'No MOQ' },
  { id: 'missing_description', label: 'No Desc' },
  { id: 'missing_packaging', label: 'No Pack' }
];

const PAGE_SIZES = [20, 50, 100];

export default function AdminProductTable({
  onEditProduct,
  onAddProduct,
  onRefresh,
  refreshKey = 0,
  categories = [],
  initialIssue = 'all',
  initialStatus = 'all',
  onConsumePreset
}) {
  const [products, setProducts] = useState([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [issueFilter, setIssueFilter] = useState(initialIssue);
  const [currencyFilter, setCurrencyFilter] = useState('all');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortOrder, setSortOrder] = useState('desc');
  const [pageSize, setPageSize] = useState(20);
  const [currentPage, setCurrentPage] = useState(1);
  const [jumpPage, setJumpPage] = useState('');
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  // Row selection for bulk actions
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkCategory, setBulkCategory] = useState('');
  const [bulkMoq, setBulkMoq] = useState('');
  const [bulkCurrency, setBulkCurrency] = useState('');

  // Dialogs / feedback
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [hardDeleteTarget, setHardDeleteTarget] = useState(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionLoading, setActionLoading] = useState(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [localRefreshKey, setLocalRefreshKey] = useState(0);
  const [feedback, setFeedback] = useState(null);

  // Apply one-shot preset filter when clicked from Overview KPI cards
  useEffect(() => {
    if (initialIssue !== 'all' || initialStatus !== 'all') {
      setIssueFilter(initialIssue);
      setStatusFilter(initialStatus);
      setCurrentPage(1);
      if (onConsumePreset) onConsumePreset();
    }
  }, [initialIssue, initialStatus, onConsumePreset]);

  // Debounce search input AND reset page atomically (prevents double fetch)
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch((prev) => {
        if (prev !== searchInput) setCurrentPage(1);
        return searchInput;
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const showToast = useCallback((msg, tone = 'success') => {
    setFeedback({ msg, tone });
    setTimeout(() => setFeedback(null), 4000);
  }, []);

  const categoryMap = useMemo(() => {
    const m = {};
    categories.forEach((c) => { m[c.id] = c.name; });
    return m;
  }, [categories]);

  // Single-request paginated fetch (categories come from parent — zero redundant requests)
  useEffect(() => {
    let cancelled = false;
    async function loadData() {
      setLoading(true);
      try {
        const result = await getAdminProductsPaginated({
          page: currentPage,
          pageSize,
          category: categoryFilter,
          search,
          status: statusFilter,
          issue: issueFilter,
          currency: currencyFilter,
          sortBy,
          sortOrder
        });
        if (cancelled) return;
        setProducts(result.products);
        setTotalCount(result.totalCount);
        setTotalPages(result.totalPages);
        setSelectedIds(new Set());
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load admin products:', err);
          showToast(err.message || 'Failed to load products.', 'error');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadData();
    return () => { cancelled = true; };
  }, [
    refreshKey,
    localRefreshKey,
    categoryFilter,
    search,
    statusFilter,
    issueFilter,
    currencyFilter,
    sortBy,
    sortOrder,
    pageSize,
    currentPage,
    showToast
  ]);

  const applyFilterResetPage = (setter) => (value) => {
    setter(value);
    setCurrentPage(1);
  };

  const toggleSort = (col) => {
    if (sortBy === col) {
      setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortOrder(col === 'name' ? 'asc' : 'desc');
    }
    setCurrentPage(1);
  };

  const renderSortIcon = (col) => {
    if (sortBy !== col) return null;
    return sortOrder === 'asc'
      ? <FiArrowUp className="inline ml-1 text-[10px]" />
      : <FiArrowDown className="inline ml-1 text-[10px]" />;
  };

  // Selection helpers
  const allOnPageSelected = products.length > 0 && products.every((p) => selectedIds.has(p.id));
  const toggleSelectAll = () => {
    if (allOnPageSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(products.map((p) => p.id)));
    }
  };
  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Single-row actions
  const handleToggleActive = async (product) => {
    setActionLoading(product.id);
    try {
      const updated = await toggleProductActive(product.id, !product.isActive);
      setProducts((prev) => prev.map((p) => p.id === product.id ? { ...p, isActive: updated.isActive } : p));
      if (onRefresh) onRefresh({ statsOnly: true });
    } catch (err) {
      showToast(err.message || 'Status update failed.', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleDuplicate = async (product) => {
    setActionLoading(product.id);
    try {
      const created = await duplicateProduct(product.id);
      showToast(`Created draft copy "${created.name}".`);
      setLocalRefreshKey((k) => k + 1);
      if (onRefresh) onRefresh({ statsOnly: true });
    } catch (err) {
      showToast(err.message || 'Duplicate failed.', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteProduct(deleteTarget.id);
      setProducts((prev) => prev.map((p) => p.id === deleteTarget.id ? { ...p, isActive: false } : p));
      setDeleteTarget(null);
      showToast('Product deactivated.');
      if (onRefresh) onRefresh({ statsOnly: true });
    } catch (err) {
      showToast(err.message || 'Deactivate failed.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleHardDelete = async () => {
    if (!hardDeleteTarget) return;
    setIsDeleting(true);
    try {
      await hardDeleteProduct(hardDeleteTarget.id);
      setHardDeleteTarget(null);
      setLocalRefreshKey((k) => k + 1);
      showToast('Product permanently deleted.');
      if (onRefresh) onRefresh({ statsOnly: true });
    } catch (err) {
      showToast(err.message || 'Permanent delete failed.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  // Bulk operations on selected IDs
  const runBulkPatch = async (patch, message) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      const count = await bulkUpdateProducts(ids, patch);
      showToast(`${message} (${count} products updated).`);
      setSelectedIds(new Set());
      setBulkCategory('');
      setBulkMoq('');
      setBulkCurrency('');
      setLocalRefreshKey((k) => k + 1);
      if (onRefresh) onRefresh({ statsOnly: true });
    } catch (err) {
      showToast(err.message || 'Bulk update failed.', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkHardDelete = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setIsDeleting(true);
    try {
      const count = await bulkHardDeleteProducts(ids);
      setBulkDeleteOpen(false);
      setSelectedIds(new Set());
      showToast(`Permanently deleted ${count} products.`);
      setLocalRefreshKey((k) => k + 1);
      if (onRefresh) onRefresh({ statsOnly: true });
    } catch (err) {
      showToast(err.message || 'Bulk delete failed.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  // Export ALL filtered products (not just current 20 rows!)
  const handleExportAllFiltered = async () => {
    setExporting(true);
    try {
      const allMatching = await fetchAllAdminProductsForExport({
        category: categoryFilter,
        search,
        status: statusFilter,
        issue: issueFilter,
        currency: currencyFilter
      });
      const suffix = issueFilter !== 'all'
        ? issueFilter
        : categoryFilter !== 'all'
        ? categoryFilter
        : statusFilter !== 'all'
        ? statusFilter
        : 'full';
      exportProductsToCsv(allMatching, categories, suffix);
      showToast(`Exported ${allMatching.length} products to CSV.`);
    } catch (err) {
      showToast(err.message || 'Export failed.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleImportComplete = () => {
    setShowImportModal(false);
    setCurrentPage(1);
    setLocalRefreshKey((k) => k + 1);
    if (onRefresh) onRefresh();
  };

  const handleJumpSubmit = (e) => {
    e.preventDefault();
    const num = parseInt(jumpPage, 10);
    if (!Number.isNaN(num) && num >= 1 && num <= totalPages) {
      setCurrentPage(num);
      setJumpPage('');
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div className={`p-2.5 rounded-lg border text-xs font-medium ${
          feedback.tone === 'error'
            ? 'bg-red-50 border-red-200 text-red-800'
            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
        }`}>
          {feedback.msg}
        </div>
      )}

      {/* Data-Quality Quick Filter Pills */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[10px] font-bold uppercase tracking-wider text-brand-gray-500 mr-1">
          Data Filter:
        </span>
        {ISSUE_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => applyFilterResetPage(setIssueFilter)(f.id)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer border ${
              issueFilter === f.id
                ? 'bg-brand-gray-900 text-white border-brand-gray-900'
                : 'bg-white text-brand-gray-600 border-brand-gray-200 hover:border-brand-gray-400'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Main Toolbar */}
      <div className="flex flex-col lg:flex-row gap-3 items-start lg:items-center justify-between">
        <div className="flex flex-1 gap-2 w-full lg:w-auto flex-wrap">
          <div className="flex items-center gap-1.5 border border-brand-gray-300 rounded px-2.5 py-1.5 bg-white flex-1 min-w-[200px] max-w-xs focus-within:border-brand-green-500">
            <FiSearch className="text-brand-gray-400 text-xs shrink-0" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, brand, salt, slug..."
              className="flex-1 text-xs text-brand-gray-900 focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => { setSearchInput(''); setSearch(''); setCurrentPage(1); }}
                className="text-brand-gray-400 hover:text-brand-gray-600 cursor-pointer"
                aria-label="Clear search"
              >
                <FiX className="text-xs" />
              </button>
            )}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => applyFilterResetPage(setCategoryFilter)(e.target.value)}
            className="border border-brand-gray-300 rounded px-2.5 py-1.5 text-xs text-brand-gray-700 bg-white"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}{cat.productCount != null ? ` (${cat.productCount})` : ''}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => applyFilterResetPage(setStatusFilter)(e.target.value)}
            className="border border-brand-gray-300 rounded px-2.5 py-1.5 text-xs text-brand-gray-700 bg-white"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>

          <select
            value={currencyFilter}
            onChange={(e) => applyFilterResetPage(setCurrencyFilter)(e.target.value)}
            className="border border-brand-gray-300 rounded px-2.5 py-1.5 text-xs text-brand-gray-700 bg-white"
          >
            <option value="all">All Currencies</option>
            <option value="INR">INR</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handleExportAllFiltered}
            disabled={exporting || totalCount === 0}
            className="flex items-center gap-1.5 px-3 py-2 border border-brand-gray-300 bg-white hover:bg-brand-gray-50 text-brand-gray-700 text-xs font-bold rounded transition-colors cursor-pointer disabled:opacity-50"
            title="Export all products matching current filters to CSV"
          >
            {exporting ? <FiLoader className="text-xs animate-spin" /> : <FiDownload className="text-xs" />}
            <span>{exporting ? 'Exporting...' : `Export (${totalCount})`}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 border border-brand-gray-300 bg-white hover:bg-brand-gray-50 text-brand-gray-700 text-xs font-bold rounded transition-colors cursor-pointer"
          >
            <FiUpload className="text-xs" />
            <span>Import CSV</span>
          </button>

          <button
            type="button"
            onClick={onAddProduct}
            className="flex items-center gap-1.5 px-4 py-2 bg-brand-green-600 hover:bg-brand-green-700 text-white text-xs font-bold rounded transition-colors cursor-pointer shadow-sm"
          >
            <FiPlus className="text-xs" />
            <span>Add Product</span>
          </button>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="bg-brand-gray-900 text-white rounded-xl px-4 py-3 flex flex-wrap items-center gap-2.5 text-xs shadow-sm">
          <span className="font-bold flex items-center gap-1.5 mr-2">
            <FiCheckSquare className="text-brand-green-400" />
            {selectedIds.size} selected
          </span>

          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => runBulkPatch({ isActive: true }, 'Activated')}
            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 rounded font-bold cursor-pointer disabled:opacity-50"
          >
            Activate
          </button>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => runBulkPatch({ isActive: false }, 'Deactivated')}
            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 rounded font-bold cursor-pointer disabled:opacity-50"
          >
            Deactivate
          </button>

          {/* Bulk Move Category */}
          <div className="flex items-center gap-1">
            <select
              value={bulkCategory}
              onChange={(e) => setBulkCategory(e.target.value)}
              className="bg-brand-gray-800 border border-brand-gray-700 rounded px-2 py-1 text-[11px] text-white"
            >
              <option value="">Move category...</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            {bulkCategory && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkPatch({ category: bulkCategory }, 'Moved category')}
                className="px-2 py-1 bg-brand-green-600 hover:bg-brand-green-700 rounded font-bold cursor-pointer"
              >
                Apply
              </button>
            )}
          </div>

          {/* Bulk Set MOQ */}
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={bulkMoq}
              onChange={(e) => setBulkMoq(e.target.value)}
              placeholder="Set MOQ..."
              className="w-24 bg-brand-gray-800 border border-brand-gray-700 rounded px-2 py-1 text-[11px] text-white placeholder-brand-gray-400"
            />
            {bulkMoq.trim() && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkPatch({ minimumOrderQuantity: bulkMoq.trim() }, 'Updated MOQ')}
                className="px-2 py-1 bg-brand-green-600 hover:bg-brand-green-700 rounded font-bold cursor-pointer"
              >
                Set
              </button>
            )}
          </div>

          {/* Bulk Set Currency */}
          <div className="flex items-center gap-1">
            <select
              value={bulkCurrency}
              onChange={(e) => setBulkCurrency(e.target.value)}
              className="bg-brand-gray-800 border border-brand-gray-700 rounded px-2 py-1 text-[11px] text-white"
            >
              <option value="">Currency...</option>
              {['USD', 'INR', 'EUR', 'GBP', 'AED', 'SAR'].map((cur) => (
                <option key={cur} value={cur}>{cur}</option>
              ))}
            </select>
            {bulkCurrency && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkPatch({ currency: bulkCurrency }, 'Updated currency')}
                className="px-2 py-1 bg-brand-green-600 hover:bg-brand-green-700 rounded font-bold cursor-pointer"
              >
                Set
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => setBulkDeleteOpen(true)}
            className="px-2.5 py-1 bg-red-600 hover:bg-red-700 rounded font-bold cursor-pointer ml-auto disabled:opacity-50"
          >
            Delete Permanently
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            className="text-brand-gray-300 hover:text-white cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {/* Product Table */}
      <div className="bg-white border border-brand-gray-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-brand-gray-200 bg-brand-gray-50 text-brand-gray-500 font-bold uppercase text-[10px] tracking-wider">
                <th className="py-2.5 px-3 w-8">
                  <input
                    type="checkbox"
                    checked={allOnPageSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all on page"
                    className="cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-3 cursor-pointer hover:text-brand-gray-900" onClick={() => toggleSort('name')}>
                  Product Name {renderSortIcon('name')}
                </th>
                <th className="py-2.5 px-3 hidden md:table-cell cursor-pointer hover:text-brand-gray-900" onClick={() => toggleSort('brand')}>
                  Brand {renderSortIcon('brand')}
                </th>
                <th className="py-2.5 px-3 cursor-pointer hover:text-brand-gray-900" onClick={() => toggleSort('category_id')}>
                  Category {renderSortIcon('category_id')}
                </th>
                <th className="py-2.5 px-3 hidden sm:table-cell cursor-pointer hover:text-brand-gray-900" onClick={() => toggleSort('price')}>
                  Price {renderSortIcon('price')}
                </th>
                <th className="py-2.5 px-3 hidden lg:table-cell">Completeness</th>
                <th className="py-2.5 px-3 text-center cursor-pointer hover:text-brand-gray-900" onClick={() => toggleSort('is_active')}>
                  Status {renderSortIcon('is_active')}
                </th>
                <th className="py-2.5 px-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-gray-100">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="py-3 px-3">
                      <div className="h-4 bg-brand-gray-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-3 text-center text-brand-gray-400 text-xs">
                    No products found matching your filters.
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const checked = selectedIds.has(p.id);
                  const missingFlags = [
                    !p.thumbnailUrl ? 'Img' : null,
                    !p.saltComposition ? 'Salt' : null,
                    !p.minimumOrderQuantity ? 'MOQ' : null,
                    (!p.price || Number(p.price) <= 0) ? 'Price' : null
                  ].filter(Boolean);

                  return (
                    <tr
                      key={p.id}
                      className={`hover:bg-brand-gray-50 transition-colors ${!p.isActive ? 'opacity-60' : ''} ${checked ? 'bg-brand-green-50/40' : ''}`}
                    >
                      <td className="py-2.5 px-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectOne(p.id)}
                          aria-label={`Select ${p.name}`}
                          className="cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2.5">
                          {p.thumbnailUrl ? (
                            <img
                              src={p.thumbnailUrl}
                              alt=""
                              loading="lazy"
                              className="w-8 h-8 rounded border border-brand-gray-200 object-contain bg-brand-gray-50 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded border border-brand-gray-200 bg-brand-gray-50 flex items-center justify-center text-brand-gray-300 shrink-0">
                              <FiPackage className="text-xs" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-brand-gray-900 line-clamp-1">{p.name}</div>
                            <div className="text-[10px] text-brand-gray-400 font-mono mt-0.5 truncate max-w-[240px]">{p.id}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-brand-gray-700 hidden md:table-cell">
                        {p.brand || '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="text-[10px] font-bold text-brand-green-700 bg-brand-green-50 border border-brand-green-200 px-1.5 py-0.5 rounded uppercase whitespace-nowrap">
                          {categoryMap[p.category] || p.category}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-brand-gray-800 hidden sm:table-cell whitespace-nowrap">
                        {p.price && Number(p.price) > 0 ? (
                          `${p.currency} ${p.price}`
                        ) : (
                          <span className="text-red-600 font-bold">{p.currency} {p.price ?? '—'}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 hidden lg:table-cell">
                        {missingFlags.length === 0 ? (
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                            Complete
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {missingFlags.map((flag) => (
                              <span
                                key={flag}
                                className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200"
                              >
                                -{flag}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(p)}
                          disabled={actionLoading === p.id}
                          className="cursor-pointer disabled:opacity-50"
                          title={p.isActive ? 'Click to deactivate' : 'Click to activate'}
                        >
                          {p.isActive ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                              <FiToggleRight className="text-sm" /> Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-brand-gray-500 bg-brand-gray-100 px-2 py-0.5 rounded">
                              <FiToggleLeft className="text-sm" /> Inactive
                            </span>
                          )}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => onEditProduct(p)}
                            className="p-1.5 text-brand-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors cursor-pointer"
                            title="Edit product"
                          >
                            <FiEdit2 className="text-xs" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(p)}
                            disabled={actionLoading === p.id}
                            className="p-1.5 text-brand-gray-500 hover:text-brand-green-700 hover:bg-brand-green-50 rounded transition-colors cursor-pointer disabled:opacity-40"
                            title="Duplicate as draft"
                          >
                            <FiCopy className="text-xs" />
                          </button>
                          {p.isActive ? (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
                              className="p-1.5 text-brand-gray-500 hover:text-amber-600 hover:bg-amber-50 rounded transition-colors cursor-pointer"
                              title="Deactivate product"
                            >
                              <FiTrash2 className="text-xs" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setHardDeleteTarget(p)}
                              className="p-1.5 text-brand-gray-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors cursor-pointer"
                              title="Permanently delete inactive product"
                            >
                              <FiTrash2 className="text-xs" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer with page size & jump-to-page */}
        <div className="border-t border-brand-gray-200 bg-brand-gray-50 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-brand-gray-500">
          <div className="flex items-center gap-3 flex-wrap">
            <span>
              {totalCount > 0 ? (
                <>
                  Showing {((currentPage - 1) * pageSize) + 1}–{Math.min(currentPage * pageSize, totalCount)} of <strong className="text-brand-gray-900">{totalCount}</strong> products
                </>
              ) : (
                'No products'
              )}
            </span>
            <select
              value={pageSize}
              onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
              className="border border-brand-gray-300 rounded px-2 py-0.5 text-[11px] bg-white text-brand-gray-700"
              aria-label="Rows per page"
            >
              {PAGE_SIZES.map((sz) => (
                <option key={sz} value={sz}>{sz} / page</option>
              ))}
            </select>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1.5 rounded hover:bg-brand-gray-200 disabled:opacity-30 cursor-pointer"
              >
                <FiChevronLeft className="text-xs" />
              </button>
              {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                let page;
                if (totalPages <= 7) page = i + 1;
                else if (currentPage <= 4) page = i + 1;
                else if (currentPage >= totalPages - 3) page = totalPages - 6 + i;
                else page = currentPage - 3 + i;
                return (
                  <button
                    key={page}
                    type="button"
                    onClick={() => setCurrentPage(page)}
                    className={`w-7 h-7 rounded text-[11px] font-bold cursor-pointer transition-colors ${
                      currentPage === page
                        ? 'bg-brand-green-600 text-white shadow-xs'
                        : 'hover:bg-brand-gray-200 text-brand-gray-700'
                    }`}
                  >
                    {page}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded hover:bg-brand-gray-200 disabled:opacity-30 cursor-pointer"
              >
                <FiChevronRight className="text-xs" />
              </button>
              <form onSubmit={handleJumpSubmit} className="flex items-center gap-1 ml-2">
                <input
                  type="number"
                  min={1}
                  max={totalPages}
                  value={jumpPage}
                  onChange={(e) => setJumpPage(e.target.value)}
                  placeholder={`/${totalPages}`}
                  className="w-14 border border-brand-gray-300 rounded px-1.5 py-0.5 text-[11px] bg-white font-mono"
                />
                <button
                  type="submit"
                  className="px-2 py-0.5 border border-brand-gray-300 bg-white hover:bg-brand-gray-100 rounded text-[11px] font-bold cursor-pointer"
                >
                  Go
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Soft Delete Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Deactivate Product"
        message={`This will deactivate "${deleteTarget?.name}" from the public catalog. The product data is preserved and can be reactivated later.`}
        confirmLabel="Deactivate"
        confirmStyle="danger"
        loading={isDeleting}
      />

      {/* Permanent Single Delete Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(hardDeleteTarget)}
        onClose={() => setHardDeleteTarget(null)}
        onConfirm={handleHardDelete}
        title="Permanently Delete Product"
        message={`This will permanently delete "${hardDeleteTarget?.name}" from the database. This action cannot be undone.`}
        confirmLabel="Delete Forever"
        confirmStyle="danger"
        loading={isDeleting}
      />

      {/* Bulk Permanent Delete Confirmation */}
      <ConfirmDialog
        isOpen={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={handleBulkHardDelete}
        title={`Permanently Delete ${selectedIds.size} Products`}
        message={`Are you sure you want to permanently delete ${selectedIds.size} selected products from the database? This cannot be undone.`}
        confirmLabel={`Delete ${selectedIds.size}`}
        confirmStyle="danger"
        loading={isDeleting}
      />

      <BulkProductImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onComplete={handleImportComplete}
        categories={categories}
      />
    </div>
  );
}
