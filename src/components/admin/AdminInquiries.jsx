import React, { useState, useEffect, useCallback } from 'react';
import { FiInbox, FiGlobe, FiSearch, FiTrash2, FiChevronLeft, FiChevronRight, FiMessageSquare, FiCheck } from 'react-icons/fi';
import ConfirmDialog from './ConfirmDialog';
import {
  getInquiriesPaginated,
  getInquiryStatusCounts,
  updateInquiryStatus,
  deleteInquiry,
  getCountryInterestSummary
} from '../../services/productService';

const STATUS_COLORS = {
  new: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', label: 'New' },
  contacted: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', label: 'Contacted' },
  quoted: { bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200', label: 'Quoted' },
  closed: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', label: 'Closed' }
};

const STATUS_OPTIONS = ['new', 'contacted', 'quoted', 'closed'];
const PAGE_SIZE = 25;

export default function AdminInquiries() {
  const [inquiries, setInquiries] = useState([]);
  const [statusCounts, setStatusCounts] = useState({ all: 0, new: 0, contacted: 0, quoted: 0, closed: 0 });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [updating, setUpdating] = useState(null);
  const [countryInterest, setCountryInterest] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [error, setError] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadInquiries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pageData, counts, interest] = await Promise.all([
        getInquiriesPaginated({ status: statusFilter, search, page, pageSize: PAGE_SIZE }),
        getInquiryStatusCounts(),
        getCountryInterestSummary(12).catch(() => [])
      ]);
      setInquiries(pageData.inquiries);
      setTotalCount(pageData.totalCount);
      setTotalPages(pageData.totalPages);
      setStatusCounts(counts);
      setCountryInterest(interest);
    } catch (err) {
      setError(err.message || 'Failed to load inquiries.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, page]);

  useEffect(() => {
    loadInquiries();
  }, [loadInquiries]);

  const handleStatusChange = async (inquiry, newStatus) => {
    const prevStatus = inquiry.status;
    setUpdating(inquiry.id);
    try {
      await updateInquiryStatus(inquiry.id, { status: newStatus });
      setInquiries((prev) => prev.map((inq) =>
        inq.id === inquiry.id ? { ...inq, status: newStatus } : inq
      ));
      setStatusCounts((prev) => ({
        ...prev,
        [prevStatus]: Math.max(0, (prev[prevStatus] || 0) - 1),
        [newStatus]: (prev[newStatus] || 0) + 1
      }));
    } catch (err) {
      setError(err.message || 'Status update failed.');
    } finally {
      setUpdating(null);
    }
  };

  const handleSaveNote = async (inquiry) => {
    setUpdating(inquiry.id);
    try {
      await updateInquiryStatus(inquiry.id, { notes: noteDraft });
      setInquiries((prev) => prev.map((inq) =>
        inq.id === inquiry.id ? { ...inq, notes: noteDraft } : inq
      ));
      setEditingNoteId(null);
    } catch (err) {
      setError(err.message || 'Failed to save note.');
    } finally {
      setUpdating(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteInquiry(deleteTarget.id);
      setDeleteTarget(null);
      await loadInquiries();
    } catch (err) {
      setError(err.message || 'Delete failed. Ensure migration 007 DELETE RLS policy is active.');
    } finally {
      setIsDeleting(false);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) +
      ' ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-brand-gray-900 uppercase tracking-wider">
            B2B Inquiries &amp; Leads
          </h3>
          <p className="text-xs text-brand-gray-500">
            {statusCounts.all} total inquiries received
          </p>
        </div>
        <div className="flex items-center gap-1.5 border border-brand-gray-300 rounded px-2.5 py-1.5 bg-white w-full sm:w-64">
          <FiSearch className="text-brand-gray-400 text-xs shrink-0" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search product, buyer, phone..."
            className="flex-1 text-xs text-brand-gray-900 focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="p-2.5 bg-red-50 border border-red-200 rounded text-red-800 text-xs">
          {error}
        </div>
      )}

      {countryInterest.length > 0 && (
        <div className="bg-white border border-brand-gray-200 rounded-xl p-3 shadow-sm">
          <div className="flex items-center gap-1.5 mb-2">
            <FiGlobe className="text-brand-green-600 text-sm" />
            <h4 className="text-[10px] font-bold uppercase tracking-wider text-brand-gray-700">
              Market interest (learned)
            </h4>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {countryInterest.slice(0, 6).map((row) => (
              <div
                key={row.country}
                className="rounded-lg border border-brand-gray-100 bg-brand-gray-50 px-2.5 py-2"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-bold text-brand-gray-900">
                    {row.countryName || row.country}
                  </span>
                  <span className="font-mono text-[10px] text-brand-gray-500">
                    {row.inquiryCount ?? '—'} leads
                  </span>
                </div>
                <p className="text-[10px] text-brand-gray-600 mt-1 line-clamp-2">
                  {row.topCategoryName || row.topCategories?.[0]?.id || 'Categories learning…'}
                  {row.topProductName ? ` · ${row.topProductName}` : ''}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Status Filter Tabs (independent server counts) */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={() => { setStatusFilter('all'); setPage(1); }}
          className={`px-3 py-1.5 rounded text-xs font-bold transition-colors cursor-pointer ${
            statusFilter === 'all'
              ? 'bg-brand-gray-900 text-white'
              : 'bg-brand-gray-100 text-brand-gray-700 hover:bg-brand-gray-200'
          }`}
        >
          All ({statusCounts.all})
        </button>
        {STATUS_OPTIONS.map((status) => {
          const config = STATUS_COLORS[status];
          return (
            <button
              key={status}
              type="button"
              onClick={() => { setStatusFilter(status); setPage(1); }}
              className={`px-3 py-1.5 rounded text-xs font-bold transition-colors cursor-pointer ${
                statusFilter === status
                  ? `${config.bg} ${config.text} border ${config.border}`
                  : 'bg-brand-gray-100 text-brand-gray-700 hover:bg-brand-gray-200'
              }`}
            >
              {config.label} ({statusCounts[status] || 0})
            </button>
          );
        })}
      </div>

      {/* Inquiries Table */}
      <div className="bg-white border border-brand-gray-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-brand-gray-200 bg-brand-gray-50 text-brand-gray-500 font-bold uppercase text-[10px] tracking-wider">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Product</th>
                <th className="py-2.5 px-3 hidden md:table-cell">Business</th>
                <th className="py-2.5 px-3 hidden sm:table-cell">Phone</th>
                <th className="py-2.5 px-3 hidden md:table-cell">Market</th>
                <th className="py-2.5 px-3 hidden lg:table-cell">Incoterm / Port</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-gray-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="py-3 px-3">
                      <div className="h-4 bg-brand-gray-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : inquiries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center">
                    <div className="flex flex-col items-center gap-2 text-brand-gray-400">
                      <FiInbox className="text-2xl" />
                      <span className="text-xs">No inquiries found</span>
                    </div>
                  </td>
                </tr>
              ) : inquiries.map((inq) => {
                const config = STATUS_COLORS[inq.status] || STATUS_COLORS.new;
                return (
                  <React.Fragment key={inq.id}>
                    <tr className="hover:bg-brand-gray-50 transition-colors">
                      <td className="py-2.5 px-3 text-brand-gray-500 font-mono text-[10px] whitespace-nowrap">
                        {formatDate(inq.created_at)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-brand-gray-900 line-clamp-1 max-w-[200px]">
                          {inq.product_name || '—'}
                        </div>
                        {inq.category_name && (
                          <div className="text-[10px] text-brand-gray-400 mt-0.5">{inq.category_name}</div>
                        )}
                        {inq.notes && editingNoteId !== inq.id && (
                          <div className="text-[10px] text-brand-green-700 mt-0.5 line-clamp-1">
                            Note: {inq.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-brand-gray-700 hidden md:table-cell">
                        {inq.business_name || '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-brand-gray-700 hidden sm:table-cell whitespace-nowrap">
                        {inq.country_code} {inq.phone || '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-brand-gray-800 hidden md:table-cell">
                        {inq.market_country || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-brand-gray-700 hidden lg:table-cell">
                        <span className="font-mono">{inq.incoterm || '—'}</span>
                        {inq.destination_port ? ` · ${inq.destination_port}` : ''}
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={inq.status}
                          onChange={(e) => handleStatusChange(inq, e.target.value)}
                          disabled={updating === inq.id}
                          className={`text-[10px] font-bold px-2 py-1 rounded border cursor-pointer focus:outline-none disabled:opacity-50 ${config.bg} ${config.text} ${config.border}`}
                        >
                          {STATUS_OPTIONS.map((s) => (
                            <option key={s} value={s}>
                              {STATUS_COLORS[s].label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(editingNoteId === inq.id ? null : inq.id);
                              setNoteDraft(inq.notes || '');
                            }}
                            className="p-1.5 text-brand-gray-500 hover:text-brand-green-700 hover:bg-brand-green-50 rounded cursor-pointer"
                            title="Add / edit internal note"
                          >
                            <FiMessageSquare className="text-xs" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(inq)}
                            className="p-1.5 text-brand-gray-500 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                            title="Delete inquiry"
                          >
                            <FiTrash2 className="text-xs" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {editingNoteId === inq.id && (
                      <tr className="bg-brand-gray-50">
                        <td colSpan={8} className="px-4 py-2.5">
                          <div className="flex gap-2 items-center">
                            <input
                              type="text"
                              value={noteDraft}
                              onChange={(e) => setNoteDraft(e.target.value)}
                              placeholder="Internal follow-up note (quote sent, MOQ confirmed, etc.)..."
                              className="flex-1 border border-brand-gray-300 rounded px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:border-brand-green-500"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveNote(inq)}
                              disabled={updating === inq.id}
                              className="px-3 py-1.5 bg-brand-green-600 hover:bg-brand-green-700 text-white text-xs font-bold rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <FiCheck className="text-xs" /> Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingNoteId(null)}
                              className="px-2.5 py-1.5 border border-brand-gray-300 bg-white text-xs font-semibold rounded cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="border-t border-brand-gray-200 bg-brand-gray-50 px-4 py-2.5 flex items-center justify-between text-xs text-brand-gray-500">
          <span>
            Showing {inquiries.length} of {totalCount} inquiries
            {statusFilter !== 'all' && ` (filtered: ${STATUS_COLORS[statusFilter]?.label})`}
          </span>
          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="p-1.5 rounded hover:bg-brand-gray-200 disabled:opacity-30 cursor-pointer"
              >
                <FiChevronLeft className="text-xs" />
              </button>
              <span className="px-2 font-mono text-[11px]">{page}/{totalPages}</span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="p-1.5 rounded hover:bg-brand-gray-200 disabled:opacity-30 cursor-pointer"
              >
                <FiChevronRight className="text-xs" />
              </button>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Inquiry"
        message={`Permanently delete the inquiry from "${deleteTarget?.business_name || deleteTarget?.phone || 'this buyer'}"?`}
        confirmLabel="Delete"
        confirmStyle="danger"
        loading={isDeleting}
      />
    </div>
  );
}
