import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import {
  getAdminCatalogStats,
  getAdminProductsPaginated,
  getAllCategories
} from '../services/adminService';
import AdminProductTable from '../components/admin/AdminProductTable';
import AdminProductForm from '../components/admin/AdminProductForm';
import AdminCategoryManager from '../components/admin/AdminCategoryManager';
import AdminCompanySettings from '../components/admin/AdminCompanySettings';
import AdminInquiries from '../components/admin/AdminInquiries';
import AdminAuditLogs from '../components/admin/AdminAuditLogs';
import PageSEO from '../components/PageSEO';
import {
  FiShield,
  FiPackage,
  FiLayers,
  FiFileText,
  FiCheckCircle,
  FiLogOut,
  FiExternalLink,
  FiSettings,
  FiInbox,
  FiBarChart2,
  FiPlus,
  FiAlertTriangle,
  FiClock
} from 'react-icons/fi';

const TABS = [
  { id: 'overview', label: 'Overview', icon: FiBarChart2 },
  { id: 'products', label: 'Products', icon: FiPackage },
  { id: 'categories', label: 'Categories', icon: FiLayers },
  { id: 'inquiries', label: 'Inquiries', icon: FiInbox },
  { id: 'audit', label: 'Audit Logs', icon: FiClock },
  { id: 'company', label: 'Company', icon: FiSettings }
];

export default function AdminDashboard() {
  const { user, signOut, isSupabaseConfigured } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');

  // Exact server-side stats + recent 8 products + shared categories
  const [stats, setStats] = useState(null);
  const [recentProducts, setRecentProducts] = useState([]);
  const [allCategories, setAllCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  // One-shot filter preset when jumping from Overview hygiene cards to Products
  const [productPreset, setProductPreset] = useState({ issue: 'all', status: 'all' });

  // Product form modal state
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [productRefreshKey, setProductRefreshKey] = useState(0);
  const [toast, setToast] = useState(null);

  const loadStats = useCallback(async () => {
    try {
      const s = await getAdminCatalogStats();
      setStats(s);
    } catch (err) {
      console.error('Failed to load catalog stats:', err);
    }
  }, []);

  const loadAllOverview = useCallback(async () => {
    try {
      const [s, recent, cats] = await Promise.all([
        getAdminCatalogStats(),
        getAdminProductsPaginated({ page: 1, pageSize: 10, sortBy: 'created_at', sortOrder: 'desc' }),
        getAllCategories()
      ]);
      setStats(s);
      setRecentProducts(recent.products);
      setAllCategories(cats);
    } catch (err) {
      console.error('Failed to load admin overview:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllOverview();
  }, [loadAllOverview]);

  const adminEmail = user?.email || 'admin@4coreexim.com';
  const provider = user?.app_metadata?.provider || 'oauth';

  const categoryMap = useMemo(() => {
    const map = {};
    allCategories.forEach((c) => { map[c.id] = c.name; });
    return map;
  }, [allCategories]);

  const newInquiryCount = stats?.newInquiries || 0;

  const jumpToProducts = (issue = 'all', status = 'all') => {
    setProductPreset({ issue, status });
    setActiveTab('products');
  };

  const handleEditProduct = (product) => {
    setEditingProduct(product);
    setShowProductForm(true);
  };

  const handleAddProduct = () => {
    setEditingProduct(null);
    setShowProductForm(true);
  };

  const handleProductSaved = (savedProduct, isEdit) => {
    setShowProductForm(false);
    setEditingProduct(null);
    setProductRefreshKey((k) => k + 1);
    loadStats();
    const label = savedProduct?.name ? `"${savedProduct.name}"` : 'Product';
    setToast(isEdit ? `${label} updated.` : `${label} added to catalog.`);
  };

  const handleProductsRefreshed = useCallback(({ statsOnly = false } = {}) => {
    if (statsOnly) {
      loadStats();
    } else {
      loadAllOverview();
    }
  }, [loadStats, loadAllOverview]);

  const handleConsumePreset = useCallback(() => {
    setProductPreset({ issue: 'all', status: 'all' });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const healthCards = stats ? [
    {
      label: 'Missing Images (Active)',
      value: stats.activeMissingImage,
      sub: `${stats.missingImage} across all products`,
      tone: 'amber',
      onClick: () => jumpToProducts('missing_image', 'active')
    },
    {
      label: 'Zero / Missing Price',
      value: stats.zeroPrice,
      sub: `${stats.activeZeroPrice} still active`,
      tone: stats.activeZeroPrice > 0 ? 'red' : 'slate',
      onClick: () => jumpToProducts('zero_price', 'all')
    },
    {
      label: 'Missing Salt (Active)',
      value: stats.activeMissingSalt,
      sub: `${stats.missingSalt} total missing`,
      tone: 'amber',
      onClick: () => jumpToProducts('missing_salt', 'active')
    },
    {
      label: 'Missing MOQ (Active)',
      value: stats.activeMissingMoq,
      sub: `${stats.missingMoq} total missing`,
      tone: 'amber',
      onClick: () => jumpToProducts('missing_moq', 'active')
    }
  ] : [];

  return (
    <div className="bg-brand-gray-50 min-h-screen py-10">
      <PageSEO
        title="Admin Console — 4Core Exim"
        description="Trade Desk administrative console."
        path="/admin"
        robots="noindex, nofollow"
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* Admin Header Banner */}
        <div className="bg-brand-gray-900 text-white rounded-xl p-6 mb-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 border border-brand-gray-800">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 bg-brand-green-600 text-white rounded-xl flex items-center justify-center font-bold text-2xl shadow-sm">
              <FiShield />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                  Trade Desk Control Console
                </h1>
                <span className="bg-brand-green-500/20 text-brand-green-400 border border-brand-green-500/30 text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                  Administrator
                </span>
              </div>
              <p className="text-xs text-brand-gray-300 mt-1">
                Authenticated Officer: <span className="font-mono text-white">{adminEmail}</span> &bull; Provider: <span className="capitalize">{provider}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/catalog"
              className="px-4 py-2 bg-brand-green-600 hover:bg-brand-green-700 text-white rounded text-xs font-bold transition-colors shadow-sm inline-flex items-center gap-1.5"
            >
              <FiExternalLink className="text-xs" />
              <span>Public Catalog View</span>
            </Link>
            <button
              type="button"
              onClick={() => signOut()}
              className="px-3 py-2 border border-brand-gray-700 hover:bg-brand-gray-800 text-brand-gray-300 rounded text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FiLogOut />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1 mb-6 overflow-x-auto pb-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const badge = tab.id === 'inquiries' && newInquiryCount > 0 ? newInquiryCount : null;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-brand-green-600 text-white shadow-sm'
                    : 'bg-white border border-brand-gray-200 text-brand-gray-600 hover:text-brand-gray-900 hover:border-brand-gray-300'
                }`}
              >
                <Icon className="text-sm" />
                <span>{tab.label}</span>
                {badge && (
                  <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                    isActive ? 'bg-white text-brand-green-700' : 'bg-brand-green-600 text-white'
                  }`}>
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ===== OVERVIEW TAB ===== */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Exact Server-Side KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => jumpToProducts('all', 'active')}
                className="text-left bg-white border border-brand-gray-200 hover:border-brand-green-400 rounded-xl p-5 shadow-sm transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase text-brand-gray-500">Live Inventory</span>
                  <div className="p-2 bg-brand-green-50 text-brand-green-600 rounded-lg">
                    <FiPackage className="text-base" />
                  </div>
                </div>
                <div className="text-2xl font-extrabold text-brand-gray-900 font-mono">
                  {loading || !stats ? '...' : stats.activeProducts.toLocaleString()}
                </div>
                <span className="text-[11px] text-brand-gray-500 mt-1 block">
                  {stats ? `${stats.totalProducts.toLocaleString()} total · ${stats.inactiveProducts.toLocaleString()} inactive` : 'Active formulations'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('categories')}
                className="text-left bg-white border border-brand-gray-200 hover:border-blue-400 rounded-xl p-5 shadow-sm transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase text-brand-gray-500">Categories</span>
                  <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
                    <FiLayers className="text-base" />
                  </div>
                </div>
                <div className="text-2xl font-extrabold text-brand-gray-900 font-mono">
                  {loading || !stats ? '...' : stats.activeCategories}
                </div>
                <span className="text-[11px] text-brand-gray-500 mt-1 block">
                  {stats?.emptyCategories != null && stats.emptyCategories > 0 ? (
                    <span className="text-amber-700 font-bold">{stats.emptyCategories} empty active</span>
                  ) : (
                    `${stats?.totalCategories ?? allCategories.length} total segments`
                  )}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('inquiries')}
                className="text-left bg-white border border-brand-gray-200 hover:border-amber-400 rounded-xl p-5 shadow-sm transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase text-brand-gray-500">B2B Inquiries</span>
                  <div className="p-2 bg-amber-50 text-amber-600 rounded-lg">
                    <FiInbox className="text-base" />
                  </div>
                </div>
                <div className="text-2xl font-extrabold text-brand-gray-900 font-mono">
                  {loading || !stats ? '...' : stats.totalInquiries}
                </div>
                <span className="text-[11px] text-brand-gray-500 mt-1 block">
                  {newInquiryCount > 0 ? (
                    <span className="text-brand-green-700 font-bold">{newInquiryCount} new awaiting response</span>
                  ) : (
                    'Total leads received'
                  )}
                </span>
              </button>

              <div className="bg-white border border-brand-gray-200 rounded-xl p-5 shadow-sm">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase text-brand-gray-500">Pharmacopeia</span>
                  <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg">
                    <FiFileText className="text-base" />
                  </div>
                </div>
                <div className="text-xs font-bold text-brand-gray-800 space-y-0.5">
                  <div>IP: <span className="font-mono text-brand-green-700">{stats?.ipCount != null ? stats.ipCount.toLocaleString() : '—'}</span></div>
                  <div>BP: <span className="font-mono text-brand-green-700">{stats?.bpCount != null ? stats.bpCount.toLocaleString() : '—'}</span> | USP: <span className="font-mono text-brand-green-700">{stats?.uspCount != null ? stats.uspCount.toLocaleString() : '—'}</span></div>
                </div>
                <span className="text-[10px] text-brand-gray-500 mt-1 block">
                  {stats?.ipCount != null ? 'Active catalog monographs' : 'Run migration 007 for exact breakdown'}
                </span>
              </div>
            </div>

            {/* Data Health / Needs Attention Cards */}
            {stats && (
              <div className="bg-white border border-brand-gray-200 rounded-xl p-5 shadow-sm">
                <div className="flex items-center gap-2 mb-3">
                  <FiAlertTriangle className="text-amber-600 text-sm" />
                  <h2 className="text-xs font-bold text-brand-gray-900 uppercase tracking-wider">
                    Catalog Data Hygiene — Click any card to fix
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {healthCards.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      onClick={c.onClick}
                      className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                        c.tone === 'red'
                          ? 'bg-red-50/70 border-red-200 hover:bg-red-50'
                          : c.tone === 'amber'
                          ? 'bg-amber-50/60 border-amber-200 hover:bg-amber-50'
                          : 'bg-brand-gray-50 border-brand-gray-200 hover:bg-brand-gray-100'
                      }`}
                    >
                      <div className="text-[10px] font-bold uppercase text-brand-gray-600">{c.label}</div>
                      <div className="text-xl font-extrabold font-mono text-brand-gray-900 mt-1">
                        {Number(c.value || 0).toLocaleString()}
                      </div>
                      <div className="text-[10px] text-brand-gray-500 mt-0.5">{c.sub}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Two Column Content */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white border border-brand-gray-200 rounded-xl p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4 border-b border-brand-gray-150 pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-brand-gray-900 uppercase tracking-wider">
                      Recent Products
                    </h2>
                    <p className="text-xs text-brand-gray-500">Latest catalog entries</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAddProduct}
                      className="px-3 py-1.5 bg-brand-green-600 hover:bg-brand-green-700 text-white rounded text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1 shadow-sm"
                    >
                      <FiPlus className="text-xs" />
                      <span>Add Product</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('products')}
                      className="text-xs font-bold text-brand-green-600 hover:text-brand-green-700 flex items-center gap-1 cursor-pointer"
                    >
                      <span>Manage All</span>
                      <FiExternalLink className="text-xs" />
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-brand-gray-200 text-brand-gray-500 font-bold uppercase text-[10px]">
                        <th className="py-2.5 px-3">Product Name</th>
                        <th className="py-2.5 px-3">Category</th>
                        <th className="py-2.5 px-3">Price</th>
                        <th className="py-2.5 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-gray-100">
                      {recentProducts.map((p) => (
                        <tr
                          key={p.id}
                          onClick={() => handleEditProduct(p)}
                          className="hover:bg-brand-gray-50 transition-colors cursor-pointer"
                        >
                          <td className="py-2.5 px-3 font-bold text-brand-gray-900">{p.name}</td>
                          <td className="py-2.5 px-3 capitalize text-brand-gray-700 text-[11px]">
                            {categoryMap[p.category] || p.category}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-brand-gray-800 whitespace-nowrap">
                            {p.currency} {p.price}
                          </td>
                          <td className="py-2.5 px-3">
                            {p.isActive !== false ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                                <FiCheckCircle className="text-[10px]" /> Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-brand-gray-500 bg-brand-gray-100 px-2 py-0.5 rounded">
                                Inactive
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 pt-3 border-t border-brand-gray-150 flex items-center justify-between text-xs text-brand-gray-500">
                  <span>
                    Showing {recentProducts.length} of {stats ? stats.totalProducts.toLocaleString() : '—'} catalog items
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('products')}
                    className="font-bold text-brand-green-600 hover:underline cursor-pointer"
                  >
                    Manage all formulations &rarr;
                  </button>
                </div>
              </div>

              <div className="space-y-6">
                <div className="bg-white border border-brand-gray-200 rounded-xl p-6 shadow-sm">
                  <h2 className="text-sm font-bold text-brand-gray-900 uppercase tracking-wider mb-3 border-b border-brand-gray-150 pb-2">
                    Quick Actions
                  </h2>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={handleAddProduct}
                      className="w-full flex items-center gap-2 px-3 py-2.5 bg-brand-green-50 hover:bg-brand-green-100 text-brand-green-800 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                    >
                      <FiPlus /> Add New Product
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpToProducts('missing_image', 'active')}
                      className="w-full flex items-center gap-2 px-3 py-2.5 bg-brand-gray-50 hover:bg-brand-gray-100 text-brand-gray-700 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                    >
                      <FiAlertTriangle className="text-amber-600" /> Fix Missing Images
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('categories')}
                      className="w-full flex items-center gap-2 px-3 py-2.5 bg-brand-gray-50 hover:bg-brand-gray-100 text-brand-gray-700 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                    >
                      <FiLayers /> Manage / Merge Categories
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('audit')}
                      className="w-full flex items-center gap-2 px-3 py-2.5 bg-brand-gray-50 hover:bg-brand-gray-100 text-brand-gray-700 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                    >
                      <FiClock /> View Audit Logs
                    </button>
                  </div>
                </div>

                <div className="bg-white border border-brand-gray-200 rounded-xl p-6 shadow-sm">
                  <h2 className="text-sm font-bold text-brand-gray-900 uppercase tracking-wider mb-3 border-b border-brand-gray-150 pb-2 flex items-center gap-2">
                    <FiSettings className="text-brand-green-600" />
                    <span>System Status</span>
                  </h2>
                  <div className="space-y-3 text-xs">
                    <div>
                      <span className="text-brand-gray-500 block text-[11px] uppercase font-bold">Supabase Database</span>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className={`w-2.5 h-2.5 rounded-full ${isSupabaseConfigured ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                        <span className="text-xs font-bold text-brand-gray-800">
                          {isSupabaseConfigured ? 'Connected' : 'Setup Required (.env)'}
                        </span>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-brand-gray-150">
                      <span className="text-brand-gray-500 block text-[11px] uppercase font-bold">Admin Email</span>
                      <div className="mt-1 p-2 bg-brand-gray-50 border border-brand-gray-200 rounded font-mono text-[11px] text-brand-gray-800 break-all">
                        {adminEmail}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ===== PRODUCTS TAB ===== */}
        {activeTab === 'products' && (
          <AdminProductTable
            onEditProduct={handleEditProduct}
            onAddProduct={handleAddProduct}
            onRefresh={handleProductsRefreshed}
            refreshKey={productRefreshKey}
            categories={allCategories}
            initialIssue={productPreset.issue}
            initialStatus={productPreset.status}
            onConsumePreset={handleConsumePreset}
          />
        )}

        {/* ===== CATEGORIES TAB ===== */}
        {activeTab === 'categories' && (
          <AdminCategoryManager onChanged={loadAllOverview} />
        )}

        {/* ===== INQUIRIES TAB ===== */}
        {activeTab === 'inquiries' && (
          <AdminInquiries />
        )}

        {/* ===== AUDIT LOGS TAB ===== */}
        {activeTab === 'audit' && (
          <AdminAuditLogs />
        )}

        {/* ===== COMPANY TAB ===== */}
        {activeTab === 'company' && (
          <AdminCompanySettings />
        )}
      </div>

      {/* Product Form Modal */}
      <AdminProductForm
        isOpen={showProductForm}
        onClose={() => { setShowProductForm(false); setEditingProduct(null); }}
        onSave={handleProductSaved}
        product={editingProduct}
        categories={allCategories}
      />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 bg-brand-gray-900 text-white text-xs font-bold rounded-lg shadow-lg border border-brand-gray-700">
          <FiCheckCircle className="text-brand-green-400 text-sm shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
