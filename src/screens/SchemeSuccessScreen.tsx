/**
 * SchemeSuccessScreen — Module 3: Real Application Status & Receipt Portal
 * Backed by GET /api/schemes/applications/mine and /receipt.
 */
import React, { useEffect, useState } from 'react';
import { TopBar } from '../components/TopBar';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useApp } from '../context/AppContext';
import { api, getAuthToken, type ServerSchemeApplication } from '../services/api';

export const SchemeSuccessScreen: React.FC = () => {
  const { isAuthenticated, activeSchemeRef, setActiveSchemeRef, navigate, showToast } = useApp();
  const [applications, setApplications] = useState<ServerSchemeApplication[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAuthenticated) return;
    setLoading(true);
    setError('');
    api
      .getMySchemeApplications()
      .then((res) => {
        setApplications(res.applications);
        if (res.applications.length > 0 && !res.applications.some((a) => a.refNo === activeSchemeRef)) {
          setActiveSchemeRef(res.applications[0].refNo);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load applications'))
      .finally(() => setLoading(false));
  }, [isAuthenticated, activeSchemeRef, setActiveSchemeRef]);

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen pb-24 lg:pb-10">
        <TopBar title="Peekbazar" subtitle="Scheme Applications / अर्ज पोचपावती" showBack />
        <main className="max-w-md mx-auto px-4 py-12">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-4">
            <span className="material-symbols-outlined text-5xl text-primary">lock</span>
            <h2 className="text-xl font-bold">Sign in to view your applications</h2>
            <button
              type="button"
              onClick={() => navigate('login')}
              className="w-full h-12 rounded-xl bg-primary text-on-primary text-sm font-bold"
            >
              Login with OTP
            </button>
          </div>
        </main>
      </div>
    );
  }

  const app = applications.find((a) => a.refNo === activeSchemeRef) || applications[0];

  const downloadReceipt = async (refNo: string) => {
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/schemes/applications/${encodeURIComponent(refNo)}/receipt`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error('Failed to download receipt');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Peekbazar-Scheme-Receipt-${refNo}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Receipt ${refNo} downloaded!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Receipt download failed', 'error');
    }
  };

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <TopBar title="Peekbazar" subtitle="Scheme Applications / अर्ज पोचपावती" showBack />

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        {loading ? (
          <div className="py-12 flex justify-center">
            <LoadingSpinner label="Loading applications..." />
          </div>
        ) : error ? (
          <div className="p-6 bg-error-container/40 border border-error/40 rounded-xl text-sm text-error text-center">
            {error}
          </div>
        ) : !app ? (
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-4">
            <span className="material-symbols-outlined text-5xl text-outline">description</span>
            <h2 className="text-xl font-bold">No scheme applications yet</h2>
            <p className="text-sm text-on-surface-variant">
              Check your eligibility and apply for PM-KUSUM, PM-KISAN, or PMFBY subsidies.
            </p>
            <button
              type="button"
              onClick={() => navigate('scheme-checker')}
              className="px-5 h-11 rounded-xl bg-primary text-on-primary text-sm font-bold"
            >
              Check Eligibility
            </button>
          </div>
        ) : (
          <>
            {applications.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {applications.map((item) => (
                  <button
                    key={item.refNo}
                    type="button"
                    onClick={() => setActiveSchemeRef(item.refNo)}
                    className={`px-3 h-9 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums ${
                      item.refNo === app.refNo
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container border border-outline-variant'
                    }`}
                  >
                    {item.refNo}
                  </button>
                ))}
              </div>
            )}

            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-6 text-center shadow-sm">
              <div className="w-16 h-16 mx-auto mb-4 bg-primary-container text-on-primary-container rounded-full flex items-center justify-center">
                <span className="material-symbols-outlined filled text-4xl">
                  {app.status === 'Rejected' ? 'cancel' : 'check_circle'}
                </span>
              </div>
              <h2 className="text-2xl font-bold text-primary">
                {app.status === 'Approved'
                  ? 'Application Approved!'
                  : app.status === 'Rejected'
                  ? 'Application Rejected'
                  : app.status === 'Needs Review'
                  ? 'Revision Requested'
                  : 'Application Submitted!'}
              </h2>
              <p className="text-xs font-semibold text-secondary mt-1.5">
                Status: {app.status} · Ref: {app.refNo}
              </p>
              {app.reviewNote && (
                <p className="text-xs text-on-surface-variant mt-2 bg-surface-container-low p-2.5 rounded-lg">
                  Officer Note: {app.reviewNote}
                </p>
              )}
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 shadow-sm space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-on-surface-variant">Scheme</span>
                <strong className="text-right">{app.schemeNameEn}</strong>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-on-surface-variant">Applicant</span>
                <strong>{app.applicantName}</strong>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-on-surface-variant">Aadhaar (Masked)</span>
                <strong className="tabular-nums">{app.aadhaar}</strong>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-on-surface-variant">District / Taluka</span>
                <strong>{app.districtTaluka}</strong>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-on-surface-variant">Land & Survey</span>
                <strong>{app.landArea} Acres · {app.surveyGutNo}</strong>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-on-surface-variant">Eligibility / Est. Subsidy</span>
                <strong className="text-primary tabular-nums">
                  {app.computedSubsidyPct}% · ₹{app.subsidyAmount.toLocaleString('en-IN')}
                </strong>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-on-surface-variant">Documents Uploaded</span>
                <strong>{app.documents.length} file(s)</strong>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => void downloadReceipt(app.refNo)}
                className="w-full h-12 bg-primary text-on-primary text-sm font-bold rounded-xl flex items-center justify-center gap-2"
              >
                <span className="material-symbols-outlined text-[20px]">download</span>
                <span>Download Receipt / पावती डाउनलोड करा</span>
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => navigate('scheme-checker')}
                  className="h-12 bg-surface-container-low border border-outline-variant text-sm font-semibold rounded-xl"
                >
                  Apply for Another
                </button>
                <button
                  type="button"
                  onClick={() => navigate('catalog')}
                  className="h-12 bg-surface-container-low border border-outline-variant text-sm font-semibold rounded-xl"
                >
                  Home / होम
                </button>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
};
