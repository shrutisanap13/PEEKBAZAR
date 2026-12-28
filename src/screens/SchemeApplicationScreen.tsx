/**
 * SchemeApplicationScreen — Module 3: Real Scheme Application & Private Document Upload
 * Submits to POST /api/schemes/applications and uploads documents to POST /api/schemes/documents.
 */
import React, { useEffect, useRef, useState } from 'react';
import { TopBar } from '../components/TopBar';
import { useApp } from '../context/AppContext';
import { api, ApiError, type SchemeCatalogItem } from '../services/api';

interface DocItem {
  nameEn: string;
  nameMr: string;
  icon: string;
  docId?: string;
  fileName?: string;
  uploading?: boolean;
  error?: string;
}

const DEFAULT_DOCS: DocItem[] = [
  { nameEn: '7/12 Extract', nameMr: '७/१२ उतारा', icon: 'description' },
  { nameEn: '8A Land Document', nameMr: 'आठ अ उतारा', icon: 'note_add' },
  { nameEn: 'Aadhaar Card Copy', nameMr: 'आधार कार्ड प्रत', icon: 'badge' },
  { nameEn: 'Bank Passbook Copy', nameMr: 'बँक पासबुक प्रत', icon: 'account_balance' },
];

export const SchemeApplicationScreen: React.FC = () => {
  const {
    isAuthenticated,
    user,
    selectedSchemeId,
    schemeDraft,
    setActiveSchemeRef,
    navigate,
    showToast,
  } = useApp();

  const [scheme, setScheme] = useState<SchemeCatalogItem | null>(null);
  const [applicantName, setApplicantName] = useState(isAuthenticated ? user.name : '');
  const [aadhaar, setAadhaar] = useState('');
  const [mobile, setMobile] = useState(
    isAuthenticated ? user.phone.replace(/\D/g, '').slice(-10) : ''
  );
  const [districtTaluka, setDistrictTaluka] = useState(
    isAuthenticated && user.district ? `${user.district}, ${user.village || ''}` : ''
  );
  const [surveyGutNo, setSurveyGutNo] = useState('');
  const [declared, setDeclared] = useState(false);
  const [documents, setDocuments] = useState<DocItem[]>(DEFAULT_DOCS);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');

  const activeDocIndexRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const idemKeyRef = useRef(`sch-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  useEffect(() => {
    api
      .getSchemes()
      .then((res) => {
        const match = res.schemes.find((s) => s.id === selectedSchemeId) || res.schemes[0] || null;
        setScheme(match);
      })
      .catch(() => {});
  }, [selectedSchemeId]);

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen pb-24 lg:pb-10">
        <TopBar title="Scheme Application" subtitle="योजना अर्ज" showBack />
        <main className="max-w-md mx-auto px-4 py-12">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-4 shadow-sm">
            <span className="material-symbols-outlined text-5xl text-primary">lock</span>
            <h2 className="text-xl font-bold text-on-surface">Sign in to apply for subsidies</h2>
            <p className="text-sm text-on-surface-variant">
              OTP sign-in is required to upload private land documents and track your application status securely.
            </p>
            <button
              type="button"
              onClick={() => navigate('login')}
              className="w-full h-12 rounded-xl bg-primary text-on-primary text-sm font-bold"
            >
              Login with OTP / ओटीपी लॉगिन
            </button>
          </div>
        </main>
      </div>
    );
  }

  const triggerUpload = (index: number) => {
    activeDocIndexRef.current = index;
    fileInputRef.current?.click();
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const idx = activeDocIndexRef.current;
    e.target.value = '';
    if (!file || idx === null) return;

    const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setDocuments((prev) =>
        prev.map((d, i) => (i === idx ? { ...d, error: 'Only PDF, JPG, PNG, or WebP allowed.' } : d))
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setDocuments((prev) =>
        prev.map((d, i) => (i === idx ? { ...d, error: 'Max file size is 5 MB.' } : d))
      );
      return;
    }

    const docItem = documents[idx];
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      setDocuments((prev) =>
        prev.map((d, i) => (i === idx ? { ...d, uploading: true, error: undefined } : d))
      );
      try {
        const uploaded = await api.uploadSchemeDocument({
          docNameEn: docItem.nameEn,
          docNameMr: docItem.nameMr,
          fileName: file.name,
          dataUrl: reader.result,
        });
        setDocuments((prev) =>
          prev.map((d, i) =>
            i === idx
              ? { ...d, uploading: false, docId: uploaded.id, fileName: uploaded.fileName, error: undefined }
              : d
          )
        );
        showToast(`Uploaded ${file.name}`, 'info');
      } catch (err) {
        setDocuments((prev) =>
          prev.map((d, i) =>
            i === idx
              ? { ...d, uploading: false, error: err instanceof Error ? err.message : 'Upload failed' }
              : d
          )
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheme || submitting) return;
    setErrors({});
    setSubmitError('');

    const localErrors: Record<string, string> = {};
    if (applicantName.trim().length < 2) localErrors.applicantName = 'Full name is required';
    if (!/^[2-9]\d{11}$/.test(aadhaar.replace(/\D/g, ''))) {
      localErrors.aadhaar = 'Enter a valid 12-digit Aadhaar number';
    }
    if (!/^[6-9]\d{9}$/.test(mobile.replace(/\D/g, '').slice(-10))) {
      localErrors.mobile = 'Enter a valid 10-digit mobile number';
    }
    if (districtTaluka.trim().length < 3) localErrors.districtTaluka = 'District & Taluka required';
    if (surveyGutNo.trim().length < 2) localErrors.surveyGutNo = 'Survey / Gut number required';
    if (!declared) localErrors.declared = 'Please confirm the declaration';

    if (Object.keys(localErrors).length > 0) {
      setErrors(localErrors);
      showToast('Please fix the highlighted fields', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.submitSchemeApplication({
        schemeId: scheme.id,
        applicantName: applicantName.trim(),
        aadhaar: aadhaar.replace(/\D/g, ''),
        mobile: mobile.replace(/\D/g, '').slice(-10),
        districtTaluka: districtTaluka.trim(),
        surveyGutNo: surveyGutNo.trim(),
        landArea: schemeDraft.landArea,
        ownership: schemeDraft.ownership,
        irrigation: schemeDraft.irrigation,
        aadhaarLinked: schemeDraft.aadhaarLinked,
        dbtEnabled: schemeDraft.dbtEnabled,
        declared,
        documentIds: documents.map((d) => d.docId).filter((id): id is string => Boolean(id)),
        idempotencyKey: idemKeyRef.current,
      });

      setActiveSchemeRef(res.application.refNo);
      showToast(`Application ${res.application.refNo} submitted!`);
      navigate('scheme-success');
    } catch (err) {
      if (err instanceof ApiError && err.details) {
        setErrors(err.details);
      }
      const msg = err instanceof Error ? err.message : 'Unable to submit application';
      setSubmitError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <TopBar title="Scheme Application" subtitle="योजना अर्ज" showBack />

      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleFileSelected}
      />

      <main className="max-w-3xl mx-auto px-4 py-5">
        {submitError && (
          <div className="mb-4 p-4 bg-error-container/40 border border-error/40 rounded-xl text-sm text-error">
            {submitError}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
          {scheme && (
            <section className="bg-surface-container-lowest rounded-xl p-5 border border-outline-variant shadow-sm flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-secondary">Selected Scheme</span>
                <h2 className="text-lg font-bold mt-0.5">{scheme.nameEn}</h2>
                <p className="text-xs text-on-surface-variant">{scheme.nameMr}</p>
              </div>
              <div className="sm:text-right">
                <span className="text-lg font-extrabold text-primary tabular-nums">
                  Up to {scheme.maxSubsidyPct}% Subsidy
                </span>
                <p className="text-xs text-on-surface-variant tabular-nums">
                  Est. ₹{scheme.estimatedSubsidy.toLocaleString('en-IN')}
                </p>
              </div>
            </section>
          )}

          <section className="bg-surface-container-lowest rounded-xl p-5 border border-outline-variant shadow-sm space-y-4">
            <div>
              <h3 className="text-base font-bold">Personal & Land Details</h3>
              <p className="text-xs text-on-surface-variant">
                Aadhaar is hashed and stored masked (XXXX XXXX 1234) — raw digits are never saved.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="app-name" className="block text-xs font-semibold mb-1">
                  Farmer Full Name / शेतकऱ्याचे पूर्ण नाव
                </label>
                <input
                  id="app-name"
                  type="text"
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  className="w-full h-12 rounded-lg border border-outline-variant bg-surface-container-low px-3.5 text-sm"
                />
                {errors.applicantName && <p className="text-xs text-error mt-1">{errors.applicantName}</p>}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="app-aadhaar" className="block text-xs font-semibold mb-1">
                    12-Digit Aadhaar Number / आधार क्रमांक
                  </label>
                  <input
                    id="app-aadhaar"
                    type="text"
                    inputMode="numeric"
                    maxLength={14}
                    placeholder="e.g. 2345 6789 0123"
                    value={aadhaar}
                    onChange={(e) => setAadhaar(e.target.value)}
                    className="w-full h-12 rounded-lg border border-outline-variant bg-surface-container-low px-3.5 text-sm tabular-nums"
                  />
                  {errors.aadhaar && <p className="text-xs text-error mt-1">{errors.aadhaar}</p>}
                </div>
                <div>
                  <label htmlFor="app-mobile" className="block text-xs font-semibold mb-1">
                    Mobile Number / मोबाईल नंबर
                  </label>
                  <input
                    id="app-mobile"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="9876543210"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    className="w-full h-12 rounded-lg border border-outline-variant bg-surface-container-low px-3.5 text-sm tabular-nums"
                  />
                  {errors.mobile && <p className="text-xs text-error mt-1">{errors.mobile}</p>}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="app-district" className="block text-xs font-semibold mb-1">
                    District & Taluka / जिल्हा व तालुका
                  </label>
                  <input
                    id="app-district"
                    type="text"
                    placeholder="e.g. Nashik, Malegaon"
                    value={districtTaluka}
                    onChange={(e) => setDistrictTaluka(e.target.value)}
                    className="w-full h-12 rounded-lg border border-outline-variant bg-surface-container-low px-3.5 text-sm"
                  />
                  {errors.districtTaluka && <p className="text-xs text-error mt-1">{errors.districtTaluka}</p>}
                </div>
                <div>
                  <label htmlFor="app-gut" className="block text-xs font-semibold mb-1">
                    Survey / Gut Number / गट नं.
                  </label>
                  <input
                    id="app-gut"
                    type="text"
                    placeholder="e.g. Gut No. 142/B"
                    value={surveyGutNo}
                    onChange={(e) => setSurveyGutNo(e.target.value)}
                    className="w-full h-12 rounded-lg border border-outline-variant bg-surface-container-low px-3.5 text-sm"
                  />
                  {errors.surveyGutNo && <p className="text-xs text-error mt-1">{errors.surveyGutNo}</p>}
                </div>
              </div>
            </div>
          </section>

          <section className="bg-surface-container-lowest rounded-xl p-5 border border-outline-variant shadow-sm space-y-3">
            <div>
              <h3 className="text-base font-bold">Private Document Upload</h3>
              <p className="text-xs text-on-surface-variant">PDF, JPG, PNG, or WebP · Max 5 MB each</p>
            </div>
            <div className="space-y-3">
              {documents.map((doc, idx) => (
                <div
                  key={doc.nameEn}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg border ${
                    doc.docId ? 'border-outline-variant bg-surface-container-low' : 'border-dashed border-outline'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${doc.docId ? 'bg-primary-container text-on-primary-container' : 'bg-surface-variant text-on-surface-variant'}`}>
                      <span className="material-symbols-outlined text-[20px]">{doc.icon}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{doc.nameEn}</p>
                      <p className="text-xs text-on-surface-variant truncate">
                        {doc.nameMr}
                        {doc.fileName ? ` · ${doc.fileName}` : ''}
                      </p>
                      {doc.error && <p className="text-xs text-error mt-0.5">{doc.error}</p>}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={doc.uploading}
                    onClick={() => triggerUpload(idx)}
                    className="px-4 h-10 border border-primary text-primary rounded-lg text-xs font-semibold hover:bg-primary hover:text-on-primary whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {doc.uploading ? 'Uploading...' : doc.docId ? 'Replace / बदला' : 'Upload File'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant shadow-sm">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={declared}
                onChange={(e) => setDeclared(e.target.checked)}
                className="mt-0.5 h-5 w-5 accent-primary shrink-0"
              />
              <span className="text-sm">
                I confirm the above information is accurate and authorize verification.
                <span className="block text-xs text-on-surface-variant mt-0.5">
                  मी खात्री देतो की वर दिलेली माहिती खरी आहे.
                </span>
              </span>
            </label>
            {errors.declared && <p className="text-xs text-error mt-1.5">{errors.declared}</p>}
          </section>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-14 bg-primary text-on-primary rounded-xl text-sm lg:text-base font-bold shadow-md hover:bg-primary-container disabled:opacity-60"
          >
            {submitting ? 'Submitting Application...' : 'Submit Scheme Application / अर्ज सबमिट करा'}
          </button>
        </form>
      </main>
    </div>
  );
};
