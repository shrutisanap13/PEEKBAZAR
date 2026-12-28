/**
 * AdminDashboardScreen — Module 2: Protected Moderation, Reports, Users & Audit Portal
 * Strictly backed by RBAC-protected /api/admin/* endpoints.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { TopBar } from '../components/TopBar';
import { SafeImage } from '../components/SafeImage';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useApp } from '../context/AppContext';
import {
  api,
  type AdminAuditLogRecord,
  type AdminOverviewResponse,
  type AdminReportRecord,
  type AdminSchemeApplicationSummary,
  type AdminUserRecord,
} from '../services/api';
import { ProduceListing } from '../types';

type AdminTab = 'reports' | 'schemes' | 'listings' | 'users' | 'audit';

export const AdminDashboardScreen: React.FC = () => {
  const { isAuthenticated, user, navigate, refreshListings, refreshAdminBadge, showToast } = useApp();

  const isAdmin = isAuthenticated && (user.role === 'admin' || user.role === 'moderator');

  const [tab, setTab] = useState<AdminTab>('reports');
  const [reportFilter, setReportFilter] = useState<'open' | 'all'>('open');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [reports, setReports] = useState<AdminReportRecord[]>([]);
  const [schemes, setSchemes] = useState<AdminSchemeApplicationSummary[]>([]);
  const [adminListings, setAdminListings] = useState<ProduceListing[]>([]);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [logs, setLogs] = useState<AdminAuditLogRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError('');
    try {
      const [ov, rpt, sch, lst, usr, aud] = await Promise.all([
        api.getAdminOverview(),
        api.getAdminReports(reportFilter),
        api.getAdminSchemes('all'),
        api.getAdminListings('all'),
        api.getAdminUsers(),
        api.getAdminAuditLogs(),
      ]);
      setOverview(ov);
      setReports(rpt.reports);
      setSchemes(sch.applications);
      setAdminListings(lst.listings);
      setUsers(usr.users);
      setLogs(aud.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin dashboard');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, reportFilter]);

  useEffect(() => {
    if (isAdmin) void loadAll();
  }, [isAdmin, loadAll]);

  const handleResolveReport = async (
    reportId: string,
    action: 'no_action' | 'hide_listing' | 'remove_listing' | 'approve_listing'
  ) => {
    try {
      await api.resolveAdminReport(reportId, action);
      showToast(`Report resolved (${action.replace('_', ' ')})`);
      await Promise.all([loadAll(), refreshListings(), refreshAdminBadge()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to resolve report', 'error');
    }
  };

  const handleModerateListing = async (
    listingId: string,
    action: 'hide_listing' | 'restore_listing' | 'remove_listing'
  ) => {
    try {
      await api.moderateListing(listingId, action);
      showToast(`Listing updated (${action.replace('_', ' ')})`);
      await Promise.all([loadAll(), refreshListings(), refreshAdminBadge()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Moderation action failed', 'error');
    }
  };

  const handleReviewScheme = async (
    refNo: string,
    status: 'Approved' | 'Needs Review' | 'Rejected'
  ) => {
    try {
      await api.reviewAdminScheme(refNo, status);
      showToast(`Scheme ${refNo} marked as ${status}`);
      await Promise.all([loadAll(), refreshAdminBadge()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to review scheme', 'error');
    }
  };

  if (!isAdmin) {
    return (
      <div className="min-h-screen pb-24 lg:pb-10">
        <TopBar title="Peekbazar Admin" subtitle="Restricted Portal / प्रशासकीय डॅशबोर्ड" showBack />
        <main className="max-w-md mx-auto px-4 py-12">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-4 shadow-sm">
            <span className="material-symbols-outlined text-5xl text-error">admin_panel_settings</span>
            <h2 className="text-xl font-bold text-on-surface">Admin Authorization Required</h2>
            <p className="text-sm text-on-surface-variant">
              This portal is protected by server-side RBAC. Sign in with an authorized Admin mobile number (seeded demo admin: <strong className="tabular-nums">9800000001</strong>).
            </p>
            <button
              type="button"
              onClick={() => navigate('login')}
              className="w-full h-12 rounded-xl bg-primary text-on-primary text-sm font-bold"
            >
              Sign in as Admin
            </button>
          </div>
        </main>
      </div>
    );
  }

  const kpis = overview?.kpis;

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <TopBar
        title="Peekbazar Admin"
        subtitle="Moderation, Reports & Audit / प्रशासकीय डॅशबोर्ड"
        rightSlot={
          <button
            type="button"
            onClick={() => void loadAll()}
            aria-label="Refresh admin data"
            className="w-10 h-10 rounded-full hover:bg-surface-container text-primary flex items-center justify-center"
          >
            <span className="material-symbols-outlined text-[20px]">refresh</span>
          </button>
        }
      />

      <main className="max-w-6xl mx-auto px-4 lg:px-8 py-5 space-y-6">
        {error && (
          <div className="p-4 bg-error-container/40 border border-error/40 rounded-xl text-sm text-error">
            {error}
          </div>
        )}

        {/* Real KPI Grid */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant shadow-sm">
            <p className="text-xs text-on-surface-variant">Farmers</p>
            <h3 className="text-2xl font-extrabold text-primary tabular-nums mt-1">
              {kpis?.totalFarmers ?? '—'}
            </h3>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant shadow-sm">
            <p className="text-xs text-on-surface-variant">Buyers</p>
            <h3 className="text-2xl font-extrabold text-secondary tabular-nums mt-1">
              {kpis?.totalBuyers ?? '—'}
            </h3>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant shadow-sm">
            <p className="text-xs text-on-surface-variant">Active Listings</p>
            <h3 className="text-2xl font-extrabold text-on-surface tabular-nums mt-1">
              {kpis?.activeListings ?? '—'}
            </h3>
          </div>
          <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant shadow-sm">
            <p className="text-xs text-on-surface-variant">Open Reports</p>
            <h3 className="text-2xl font-extrabold text-error tabular-nums mt-1">
              {kpis?.openReports ?? '—'}
            </h3>
          </div>
        </section>

        {/* Order Volume Banner */}
        <section className="bg-primary-container text-on-primary-container p-5 rounded-xl shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs opacity-90">Total Order Volume (DB)</p>
            <h3 className="text-2xl lg:text-3xl font-extrabold tabular-nums mt-0.5">
              ₹{(kpis?.orderVolumeInr ?? 0).toLocaleString('en-IN')}
            </h3>
            <p className="text-xs opacity-85 mt-1 tabular-nums">
              {kpis?.totalOrders ?? 0} orders · {kpis?.totalCalls ?? 0} call clicks recorded
            </p>
          </div>
          {overview?.funnel && Object.keys(overview.funnel).length > 0 && (
            <div className="flex flex-wrap gap-2 text-xs">
              {Object.entries(overview.funnel).map(([k, v]) => (
                <span key={k} className="bg-white/15 px-2.5 py-1 rounded-lg tabular-nums">
                  {k}: <strong>{v}</strong>
                </span>
              ))}
            </div>
          )}
        </section>

        {/* Tabs */}
        <div className="flex gap-2 border-b border-outline-variant pb-2.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'reports', label: `Reports (${kpis?.openReports ?? 0})` },
              { id: 'schemes', label: `Schemes (${kpis?.pendingSchemes ?? 0})` },
              { id: 'listings', label: `Listings (${adminListings.length})` },
              { id: 'users', label: `Users (${users.length})` },
              { id: 'audit', label: `Audit Log (${logs.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 h-10 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container text-on-surface-variant'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <LoadingSpinner label="Loading moderation data..." />
          </div>
        ) : tab === 'reports' ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setReportFilter('open')}
                className={`px-3 h-8 rounded-lg text-xs font-semibold ${
                  reportFilter === 'open' ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container'
                }`}
              >
                Open Only
              </button>
              <button
                type="button"
                onClick={() => setReportFilter('all')}
                className={`px-3 h-8 rounded-lg text-xs font-semibold ${
                  reportFilter === 'all' ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container'
                }`}
              >
                All Reports
              </button>
            </div>
            {reports.length === 0 ? (
              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-8 text-center">
                <p className="text-sm font-semibold text-on-surface">No {reportFilter === 'open' ? 'open ' : ''}reports in queue.</p>
              </div>
            ) : (
              reports.map((r) => (
                <article key={r.id} className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="w-14 h-14 rounded-lg overflow-hidden bg-surface-container shrink-0">
                      <SafeImage src={r.imageUrl} alt={r.listingNameEn} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between gap-2">
                        <h4 className="font-bold text-sm truncate">{r.listingNameEn}</h4>
                        <span className="text-xs font-bold text-error capitalize shrink-0">{r.reason.replace('_', ' ')}</span>
                      </div>
                      <p className="text-xs text-on-surface-variant">{r.sellerName} · {r.location}</p>
                      <p className="text-xs font-semibold text-primary mt-0.5">{r.priceLabel}</p>
                      {r.details && <p className="text-xs text-on-surface mt-1">{r.details}</p>}
                    </div>
                  </div>
                  {r.status === 'open' ? (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-outline-variant/40">
                      <button
                        type="button"
                        onClick={() => void handleResolveReport(r.id, 'no_action')}
                        className="px-3 h-9 rounded-lg border border-outline-variant text-xs font-semibold"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolveReport(r.id, 'hide_listing')}
                        className="px-3 h-9 rounded-lg bg-secondary-container text-on-secondary-container text-xs font-semibold"
                      >
                        Hide Listing
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolveReport(r.id, 'remove_listing')}
                        className="px-3 h-9 rounded-lg bg-error text-on-error text-xs font-semibold"
                      >
                        Remove Listing
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-secondary font-semibold pt-2 border-t border-outline-variant/40">
                      Closed: {r.resolution}
                    </p>
                  )}
                </article>
              ))
            )}
          </div>
        ) : tab === 'schemes' ? (
          <div className="space-y-3">
            {schemes.length === 0 ? (
              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-8 text-center">
                <p className="text-sm font-semibold text-on-surface">No scheme applications submitted yet.</p>
              </div>
            ) : (
              schemes.map((s) => (
                <article key={s.refNo} className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap justify-between items-start gap-2">
                    <div>
                      <h4 className="text-sm font-bold">{s.schemeNameEn} ({s.refNo})</h4>
                      <p className="text-xs text-on-surface-variant">
                        {s.applicantName} · {s.aadhaarMasked} · {s.districtTaluka}
                      </p>
                      <p className="text-xs text-primary font-semibold mt-0.5 tabular-nums">
                        {s.landArea} Acres ({s.ownership}) · {s.computedSubsidyPct}% (₹{s.subsidyAmount.toLocaleString('en-IN')}) · {s.docCount} doc(s)
                      </p>
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-surface-container text-primary">
                      {s.status}
                    </span>
                  </div>
                  {['Under Review', 'Needs Review'].includes(s.status) && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-outline-variant/40">
                      <button
                        type="button"
                        onClick={() => void handleReviewScheme(s.refNo, 'Approved')}
                        className="px-3 h-9 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReviewScheme(s.refNo, 'Needs Review')}
                        className="px-3 h-9 rounded-lg bg-secondary-container text-on-secondary-container text-xs font-semibold"
                      >
                        Request Revision
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReviewScheme(s.refNo, 'Rejected')}
                        className="px-3 h-9 rounded-lg bg-error text-on-error text-xs font-semibold"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
        ) : tab === 'listings' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {adminListings.map((l) => (
              <div key={l.id} className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">{l.nameEn}</div>
                  <div className="text-xs text-on-surface-variant">{l.village}, {l.district} · {l.status}</div>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  {l.status === 'active' ? (
                    <button
                      type="button"
                      onClick={() => void handleModerateListing(l.id, 'hide_listing')}
                      className="px-2.5 h-8 rounded-lg border border-outline-variant text-xs font-semibold"
                    >
                      Hide
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleModerateListing(l.id, 'restore_listing')}
                      className="px-2.5 h-8 rounded-lg bg-primary text-on-primary text-xs font-semibold"
                    >
                      Restore
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleModerateListing(l.id, 'remove_listing')}
                    className="px-2.5 h-8 rounded-lg border border-error/50 text-error text-xs font-semibold"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : tab === 'users' ? (
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl divide-y divide-outline-variant/40">
            {users.map((u) => (
              <div key={u.id} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold">{u.name}</div>
                  <div className="text-xs text-on-surface-variant tabular-nums">
                    {u.maskedPhone} · {u.location}
                  </div>
                </div>
                <span className="text-xs font-bold capitalize px-2.5 py-1 rounded-full bg-surface-container text-primary">
                  {u.role}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl divide-y divide-outline-variant/40">
            {logs.map((entry) => (
              <div key={entry.id} className="p-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-on-surface">
                    {entry.action} <span className="text-xs text-outline">({entry.entityType})</span>
                  </div>
                  <div className="text-xs text-on-surface-variant truncate">
                    {entry.actorName || 'System'} · {entry.entityId} {entry.reason ? `— ${entry.reason}` : ''}
                  </div>
                </div>
                <span className="text-[11px] text-outline shrink-0 tabular-nums">
                  {new Date(entry.createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};
