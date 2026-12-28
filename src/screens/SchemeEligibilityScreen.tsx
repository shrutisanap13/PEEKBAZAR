/**
 * SchemeEligibilityScreen — Module 3: Server-Driven Eligibility Checker
 * Loads real schemes from GET /api/schemes and checks via POST /api/schemes/check-eligibility.
 */
import React, { useEffect, useState } from 'react';
import { TopBar } from '../components/TopBar';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useApp } from '../context/AppContext';
import {
  api,
  type SchemeCatalogItem,
  type SchemeEligibilityResponse,
} from '../services/api';

const IRRIGATION_OPTIONS = [
  { id: 'Borewell', label: 'Borewell / बोरवेल' },
  { id: 'Open Well', label: 'Open Well / विहीर' },
  { id: 'Canal', label: 'Canal / कालवा' },
  { id: 'Rainfed', label: 'Rainfed / जिरायत' },
];

export const SchemeEligibilityScreen: React.FC = () => {
  const { selectedSchemeId, setSelectedSchemeId, schemeDraft, setSchemeDraft, navigate, showToast } =
    useApp();

  const [schemes, setSchemes] = useState<SchemeCatalogItem[]>([]);
  const [loadingSchemes, setLoadingSchemes] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<SchemeEligibilityResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadingSchemes(true);
    api
      .getSchemes()
      .then((res) => {
        if (cancelled) return;
        setSchemes(res.schemes);
        if (res.schemes.length > 0 && !res.schemes.some((s) => s.id === selectedSchemeId)) {
          setSelectedSchemeId(res.schemes[0].id);
        }
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Unable to load schemes');
      })
      .finally(() => {
        if (!cancelled) setLoadingSchemes(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSchemeId, setSelectedSchemeId]);

  const activeScheme = schemes.find((s) => s.id === selectedSchemeId) || schemes[0];

  const toggleIrrigation = (id: string) => {
    const exists = schemeDraft.irrigation.includes(id);
    setSchemeDraft({
      irrigation: exists
        ? schemeDraft.irrigation.filter((item) => item !== id)
        : [...schemeDraft.irrigation, id],
    });
  };

  const handleCheck = async () => {
    if (!activeScheme) return;
    setChecking(true);
    try {
      const res = await api.checkSchemeEligibility({
        schemeId: activeScheme.id,
        ownership: schemeDraft.ownership,
        landArea: schemeDraft.landArea,
        aadhaarLinked: schemeDraft.aadhaarLinked,
        dbtEnabled: schemeDraft.dbtEnabled,
      });
      setResult(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Eligibility check failed', 'error');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <TopBar
        title="Scheme Eligibility / योजना पात्रता"
        showBack
        rightSlot={
          <button
            type="button"
            onClick={() => navigate('scheme-success')}
            className="hidden sm:inline-flex items-center gap-1 px-3 h-9 rounded-full text-xs font-semibold text-primary hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[16px]">description</span>
            My Applications
          </button>
        }
      />

      <main className="max-w-2xl mx-auto px-4 py-5 space-y-5">
        <div className="bg-surface-container-low border border-outline-variant rounded-xl p-4 flex items-start gap-3">
          <span className="material-symbols-outlined filled text-primary text-3xl shrink-0">
            verified
          </span>
          <div>
            <h2 className="text-base font-bold text-on-surface">
              Scheme Eligibility Checker / योजना पात्रता तपासणी
            </h2>
            <p className="text-xs text-on-surface-variant mt-1 leading-relaxed">
              Check your eligibility against official scheme rules stored on the server. / सरकारी कृषी अनुदानासाठी तुमची पात्रता तपासा.
            </p>
          </div>
        </div>

        {loadingSchemes ? (
          <div className="py-12 flex justify-center">
            <LoadingSpinner label="Loading government schemes..." />
          </div>
        ) : loadError ? (
          <div className="bg-surface-container-lowest border border-error/40 rounded-xl p-6 text-center text-sm text-error">
            {loadError}
          </div>
        ) : (
          <>
            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 shadow-sm space-y-2.5">
              <label htmlFor="scheme-select" className="block text-sm font-semibold text-on-surface">
                Select Scheme / योजना निवडा
              </label>
              <select
                id="scheme-select"
                value={activeScheme?.id || ''}
                onChange={(e) => {
                  setSelectedSchemeId(e.target.value);
                  setResult(null);
                }}
                className="w-full h-12 px-3 bg-surface border border-outline-variant rounded-lg text-sm"
              >
                {schemes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nameEn} / {s.nameMr}
                  </option>
                ))}
              </select>
              {activeScheme && (
                <p className="text-xs text-on-surface-variant">{activeScheme.descriptionEn}</p>
              )}
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 shadow-sm space-y-6">
              <div className="space-y-2">
                <span className="block text-sm font-semibold text-on-surface">
                  Land Ownership (शेतजमीन मालकी)
                </span>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'Landowner', mr: 'मालक' },
                      { id: 'Tenant', mr: 'भाडेकरू' },
                      { id: 'Labourer', mr: 'शेतमजूर' },
                    ] as const
                  ).map((opt) => {
                    const active = schemeDraft.ownership === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setSchemeDraft({ ownership: opt.id });
                          setResult(null);
                        }}
                        className={`border rounded-lg p-3 text-center flex flex-col items-center justify-center ${
                          active
                            ? 'border-primary bg-secondary-container/40 font-bold ring-1 ring-primary'
                            : 'border-outline-variant hover:border-primary/60'
                        }`}
                      >
                        <span className="text-sm">{opt.id}</span>
                        <span className="text-xs text-on-surface-variant mt-0.5">{opt.mr}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="land-area" className="block text-sm font-semibold text-on-surface">
                  Cultivable Land Area in Acres (लागवडीयोग्य क्षेत्र - एकरमध्ये)
                </label>
                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={() => {
                      setSchemeDraft({ landArea: Math.max(0.5, Number((schemeDraft.landArea - 0.5).toFixed(1))) });
                      setResult(null);
                    }}
                    className="w-12 h-12 bg-surface-container border border-outline-variant rounded-l-lg flex items-center justify-center"
                  >
                    <span className="material-symbols-outlined">remove</span>
                  </button>
                  <input
                    id="land-area"
                    type="number"
                    min={0.5}
                    step={0.5}
                    value={schemeDraft.landArea}
                    onChange={(e) => {
                      setSchemeDraft({ landArea: Math.max(0, Number(e.target.value) || 0) });
                      setResult(null);
                    }}
                    className="flex-1 h-12 text-center border-y border-outline-variant bg-surface font-bold text-lg tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSchemeDraft({ landArea: Number((schemeDraft.landArea + 0.5).toFixed(1)) });
                      setResult(null);
                    }}
                    className="w-12 h-12 bg-surface-container border border-outline-variant rounded-r-lg flex items-center justify-center"
                  >
                    <span className="material-symbols-outlined">add</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-sm font-semibold text-on-surface">
                  Irrigation Source (पाण्याचा स्त्रोत)
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {IRRIGATION_OPTIONS.map((opt) => {
                    const active = schemeDraft.irrigation.includes(opt.id);
                    return (
                      <label
                        key={opt.id}
                        className={`flex items-center gap-2.5 p-3 border rounded-lg cursor-pointer ${
                          active ? 'border-primary bg-surface-container-low' : 'border-outline-variant'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleIrrigation(opt.id)}
                          className="w-4 h-4 accent-primary"
                        />
                        <span className="text-xs sm:text-sm">{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3">
                <label className="flex items-center justify-between gap-3 p-3.5 border border-outline-variant rounded-lg cursor-pointer">
                  <div>
                    <span className="block text-sm font-semibold">Aadhaar Card Linkage Status</span>
                    <span className="text-xs text-on-surface-variant">आधार कार्ड बँक आणि जमिनीशी संलग्न आहे का?</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={schemeDraft.aadhaarLinked}
                    onChange={(e) => {
                      setSchemeDraft({ aadhaarLinked: e.target.checked });
                      setResult(null);
                    }}
                    className="w-5 h-5 accent-primary shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-3.5 border border-outline-variant rounded-lg cursor-pointer">
                  <div>
                    <span className="block text-sm font-semibold">Bank Account with DBT Enabled</span>
                    <span className="text-xs text-on-surface-variant">डीबीटी सक्षम बँक खाते उपलब्ध आहे का?</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={schemeDraft.dbtEnabled}
                    onChange={(e) => {
                      setSchemeDraft({ dbtEnabled: e.target.checked });
                      setResult(null);
                    }}
                    className="w-5 h-5 accent-primary shrink-0"
                  />
                </label>
              </div>
            </div>

            <button
              type="button"
              disabled={checking}
              onClick={() => void handleCheck()}
              className="w-full h-12 bg-primary text-on-primary text-sm font-bold rounded-xl flex items-center justify-center gap-2 shadow-sm hover:bg-primary-container disabled:opacity-60"
            >
              <span className="material-symbols-outlined">rule</span>
              <span>{checking ? 'Checking...' : 'Check Eligibility / पात्रता तपासा'}</span>
            </button>

            {result && (
              <div
                className={`border rounded-xl p-5 space-y-4 shadow-md animate-fade-in ${
                  result.eligible
                    ? 'bg-secondary-container border-secondary/30'
                    : 'bg-error-container border-error/30'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`material-symbols-outlined filled text-4xl shrink-0 ${
                      result.eligible ? 'text-primary' : 'text-error'
                    }`}
                  >
                    {result.eligible ? 'celebration' : 'info'}
                  </span>
                  <div>
                    <h3 className={`text-lg font-bold ${result.eligible ? 'text-on-secondary-container' : 'text-on-error-container'}`}>
                      {result.eligible
                        ? `Eligible for up to ${result.computedSubsidyPct}% subsidy`
                        : 'Not Yet Eligible'}
                    </h3>
                    {!result.eligible && (
                      <ul className="mt-1.5 space-y-1 text-xs text-on-error-container list-disc pl-4">
                        {result.reasonsEn.map((reason, i) => (
                          <li key={i}>
                            {reason}
                            {result.reasonsMr[i] && <span className="block opacity-85">{result.reasonsMr[i]}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {result.eligible && (
                  <>
                    <div className="bg-surface-container-lowest rounded-lg p-3.5 text-xs space-y-2">
                      <div className="flex justify-between gap-2">
                        <span className="text-on-surface-variant">Estimated Subsidy:</span>
                        <strong className="text-primary tabular-nums">
                          ₹{result.estimatedSubsidy.toLocaleString('en-IN')}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-on-surface-variant">Farmer Contribution:</span>
                        <strong className="tabular-nums">
                          ₹{result.farmerContribution.toLocaleString('en-IN')}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-on-surface-variant">Required Documents:</span>
                        <strong className="text-right">{result.requiredDocs.join(', ')}</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('scheme-apply')}
                      className="w-full h-12 bg-primary text-on-primary text-sm font-bold rounded-xl flex items-center justify-center gap-2"
                    >
                      <span className="material-symbols-outlined">arrow_forward</span>
                      <span>Proceed to Apply / अर्ज करण्यासाठी पुढे जा</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};
