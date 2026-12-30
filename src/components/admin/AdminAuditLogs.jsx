import React, { useState, useEffect, useCallback } from 'react';
import { FiSearch, FiChevronLeft, FiChevronRight, FiClock, FiChevronDown, FiChevronUp, FiRefreshCw } from 'react-icons/fi';
import { getAuditLogs } from '../../services/adminService';

const ACTION_STYLES = {
  create: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  update: 'bg-blue-50 text-blue-700 border-blue-200',
  delete: 'bg-red-50 text-red-700 border-red-200',
  status_change: 'bg-amber-50 text-amber-700 border-amber-200',
  bulk_import: 'bg-purple-50 text-purple-700 border-purple-200',
  bulk_export: 'bg-brand-gray-100 text-brand-gray-700 border-brand-gray-200'
};

const PAGE_SIZE = 25;

export default function AdminAuditLogs() {
  const [logs, setLogs] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('all');
  const [entityFilter, setEntityFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAuditLogs({
        page,
        pageSize: PAGE_SIZE,
        action: actionFilter,
        entityType: entityFilter,
        search
      });
      setLogs(res.logs);
      setTotalCount(res.totalCount);
      setTotalPages(res.totalPages);
    } catch (err) {
      setError(err.message || 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [page, actionFilter, entityFilter, search]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) +
      ' ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-brand-gray-900 uppercase tracking-wider">
            Admin Activity &amp; Audit Logs
          </h3>
          <p className="text-xs text-brand-gray-500">
            {totalCount} recorded administrative events
          </p>
        </div>
        <button
          type="button"
          onClick={loadLogs}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-brand-gray-300 bg-white hover:bg-brand-gray-50 text-brand-gray-700 text-xs font-bold rounded cursor-pointer self-start sm:self-auto"
        >
          <FiRefreshCw className={`text-xs ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <div className="flex items-center gap-1.5 border border-brand-gray-300 rounded px-2.5 py-1.5 bg-white flex-1 min-w-[200px] max-w-xs">
          <FiSearch className="text-brand-gray-400 text-xs shrink-0" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Filter by actor email or entity ID..."
            className="flex-1 text-xs text-brand-gray-900 focus:outline-none"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => { setActionFilter(e.target.value); setPage(1); }}
          className="border border-brand-gray-300 rounded px-2.5 py-1.5 text-xs text-brand-gray-700 bg-white"
        >
          <option value="all">All Actions</option>
          <option value="create">Create</option>
          <option value="update">Update</option>
          <option value="delete">Delete</option>
          <option value="status_change">Status Change</option>
          <option value="bulk_import">Bulk Import</option>
          <option value="bulk_export">Bulk Export</option>
        </select>
        <select
          value={entityFilter}
          onChange={(e) => { setEntityFilter(e.target.value); setPage(1); }}
          className="border border-brand-gray-300 rounded px-2.5 py-1.5 text-xs text-brand-gray-700 bg-white"
        >
          <option value="all">All Entities</option>
          <option value="product">Products</option>
          <option value="category">Categories</option>
          <option value="inquiry">Inquiries</option>
          <option value="company">Company Settings</option>
        </select>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-xs">
          {error}
        </div>
      )}

      <div className="bg-white border border-brand-gray-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-brand-gray-200 bg-brand-gray-50 text-brand-gray-500 font-bold uppercase text-[10px] tracking-wider">
                <th className="py-2.5 px-3">Timestamp</th>
                <th className="py-2.5 px-3">Actor</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Entity</th>
                <th className="py-2.5 px-3">Entity ID</th>
                <th className="py-2.5 px-3 text-right">Details</th>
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
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-brand-gray-400">
                    <FiClock className="text-2xl mx-auto mb-2" />
                    <p className="text-xs">No audit events recorded yet.</p>
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const isExpanded = expandedId === log.id;
                  const hasChanges = log.changes && Object.keys(log.changes).length > 0;
                  return (
                    <React.Fragment key={log.id}>
                      <tr className="hover:bg-brand-gray-50 transition-colors">
                        <td className="py-2.5 px-3 font-mono text-[10px] text-brand-gray-500 whitespace-nowrap">
                          {formatDate(log.created_at)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-brand-gray-800">
                          {log.actor_email}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${ACTION_STYLES[log.action] || 'bg-brand-gray-100 text-brand-gray-700 border-brand-gray-200'}`}>
                            {String(log.action).replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 capitalize text-brand-gray-700 font-semibold">
                          {log.entity_type}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-brand-gray-600 max-w-[220px] truncate">
                          {log.entity_id}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {hasChanges ? (
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : log.id)}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-brand-green-700 hover:underline cursor-pointer"
                            >
                              <span>{isExpanded ? 'Hide' : 'Diff'}</span>
                              {isExpanded ? <FiChevronUp /> : <FiChevronDown />}
                            </button>
                          ) : (
                            <span className="text-[10px] text-brand-gray-300">—</span>
                          )}
                        </td>
                      </tr>
                      {isExpanded && hasChanges && (
                        <tr className="bg-brand-gray-50/70">
                          <td colSpan={6} className="px-4 py-3">
                            <pre className="text-[10px] font-mono text-brand-gray-700 bg-white border border-brand-gray-200 rounded-lg p-3 overflow-x-auto max-h-48">
                              {JSON.stringify(log.changes, null, 2)}
                            </pre>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="border-t border-brand-gray-200 bg-brand-gray-50 px-4 py-2.5 flex items-center justify-between text-xs text-brand-gray-500">
            <span>Page {page} of {totalPages} ({totalCount} events)</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="p-1.5 rounded hover:bg-brand-gray-200 disabled:opacity-30 cursor-pointer"
              >
                <FiChevronLeft className="text-xs" />
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="p-1.5 rounded hover:bg-brand-gray-200 disabled:opacity-30 cursor-pointer"
              >
                <FiChevronRight className="text-xs" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
