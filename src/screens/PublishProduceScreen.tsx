/**
 * PublishProduceScreen — Module 1: Publish Produce / शेतमाल नोंदणी
 * Connected to real backend APIs: POST /api/uploads/image, POST /api/listings,
 * POST /api/ai/price-intelligence, and idempotency-key duplicate prevention.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from '../components/TopBar';
import { PriceIntelligenceCard } from '../components/PriceIntelligenceCard';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useApp } from '../context/AppContext';
import { api, ApiError } from '../services/api';
import { ProduceListing } from '../types';
import {
  validatePrice,
  validateQuantity,
  validateSellerName,
  validateMobileNumber,
  sanitizeString,
} from '../utils/validation';
import { getPriceIntelligence, type PriceIntelligence } from '../services/gemini';

interface FormErrors {
  crop?: string;
  quantity?: string;
  price?: string;
  district?: string;
  village?: string;
  sellerName?: string;
  mobile?: string;
}

function makeIdempotencyKey(): string {
  return `pub-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export const PublishProduceScreen: React.FC = () => {
  const {
    addListing,
    cropTaxonomy,
    districts: contextDistricts,
    navigate,
    user,
    isAuthenticated,
    showToast,
  } = useApp();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const idempotencyKeyRef = useRef<string>(makeIdempotencyKey());

  const districtOptions = useMemo(
    () => contextDistricts.filter((d) => !d.toLowerCase().startsWith('all ')),
    [contextDistricts]
  );

  // Form state
  const [cropKey, setCropKey] = useState('');
  const [quantity, setQuantity] = useState('');
  const [qtyUnit, setQtyUnit] = useState('Quintal');
  const [price, setPrice] = useState('');
  const [priceUnit, setPriceUnit] = useState('Quintal');
  const [district, setDistrict] = useState('');
  const [village, setVillage] = useState('');
  const [sellerName, setSellerName] = useState(isAuthenticated ? user.name : '');
  const [mobile, setMobile] = useState(
    isAuthenticated ? user.phone.replace(/\D/g, '').slice(-10) : ''
  );
  const [description, setDescription] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string>('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [isOrganic, setIsOrganic] = useState(false);

  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState('');
  const [priceWarning, setPriceWarning] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [publishedListing, setPublishedListing] = useState<ProduceListing | null>(null);

  const [priceIntel, setPriceIntel] = useState<PriceIntelligence | null>(null);
  const [loadingPriceIntel, setLoadingPriceIntel] = useState(false);

  useEffect(() => {
    void api.trackEvent('listing_form_started');
  }, []);

  const selectedCrop = cropTaxonomy.find((c) => c.slug === cropKey);

  useEffect(() => {
    if (!selectedCrop || !district) {
      setPriceIntel(null);
      return;
    }

    let cancelled = false;
    setLoadingPriceIntel(true);
    const timer = window.setTimeout(() => {
      getPriceIntelligence(
        selectedCrop.nameEn,
        district,
        priceUnit,
        price ? Number(price) : undefined
      )
        .then((intel) => {
          if (!cancelled) setPriceIntel(intel);
        })
        .finally(() => {
          if (!cancelled) setLoadingPriceIntel(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selectedCrop, district, priceUnit, price]);

  const handleCropChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const val = e.target.value;
      setCropKey(val);
      const crop = cropTaxonomy.find((c) => c.slug === val);
      if (crop) {
        setQtyUnit(crop.defaultUnit);
        setPriceUnit(crop.defaultPriceUnit);
      }
      setErrors((prev) => ({ ...prev, crop: undefined }));
    },
    [cropTaxonomy]
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setPhotoError('Only JPG, PNG, or WebP images are allowed.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Image must be smaller than 5 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      setPhotoPreview(dataUrl);
      setIsUploadingPhoto(true);
      try {
        const uploaded = await api.uploadImage(dataUrl, file.name);
        setUploadedPhotoUrl(uploaded.url);
        showToast('Photo uploaded / फोटो अपलोड झाला', 'info');
      } catch (err) {
        setUploadedPhotoUrl('');
        setPhotoError(
          err instanceof Error
            ? `${err.message} You can retry or publish without a photo.`
            : 'Photo upload failed. You can retry or publish without a photo.'
        );
      } finally {
        setIsUploadingPhoto(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};
    let isValid = true;

    if (!cropKey) {
      newErrors.crop = 'Please select a crop / कृपया पीक निवडा';
      isValid = false;
    }
    const qtyValidation = validateQuantity(quantity, qtyUnit);
    if (!qtyValidation.valid) {
      newErrors.quantity = qtyValidation.error;
      isValid = false;
    }
    const priceValidation = validatePrice(price, priceUnit, cropKey);
    if (!priceValidation.valid) {
      newErrors.price = priceValidation.error;
      isValid = false;
    } else {
      setPriceWarning(priceValidation.warning || '');
    }
    if (!district) {
      newErrors.district = 'Please select a district / जिल्हा निवडा';
      isValid = false;
    }
    if (sanitizeString(village).length < 2) {
      newErrors.village = 'Enter your village name / गावाचे नाव टाका';
      isValid = false;
    }
    const nameValidation = validateSellerName(sellerName);
    if (!nameValidation.valid) {
      newErrors.sellerName = nameValidation.error;
      isValid = false;
    }
    const mobileValidation = validateMobileNumber(mobile);
    if (!mobileValidation.valid) {
      newErrors.mobile = mobileValidation.error;
      isValid = false;
    }

    setErrors(newErrors);
    void api.trackEvent('listing_submit_attempted', {
      properties: {
        fieldErrorCount: Object.keys(newErrors).length,
        hasImage: Boolean(uploadedPhotoUrl),
      },
    });
    return isValid;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isUploadingPhoto) return;
    setSubmitError('');

    if (!validateForm() || !selectedCrop) {
      showToast('Please fix the form errors before publishing / कृपया चुका दुरुस्त करा', 'error');
      window.setTimeout(() => {
        document.querySelector('[aria-invalid="true"]')?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 100);
      return;
    }

    setIsSubmitting(true);
    try {
      const cleanVillage = sanitizeString(village);
      const cleanSellerName = sanitizeString(sellerName);
      const created = await addListing({
        cropId: selectedCrop.id,
        nameEn: `${district} ${selectedCrop.nameEn}`,
        nameMr: selectedCrop.nameMr,
        category: isOrganic ? 'Organic' : selectedCrop.category,
        district,
        village: cleanVillage,
        quantity: Number(quantity),
        unit: qtyUnit,
        price: Number(price),
        priceUnit,
        grade: isOrganic ? 'Grade A Organic' : 'Grade A',
        isOrganic,
        sellerName: cleanSellerName,
        sellerNameMr: cleanSellerName,
        sellerPhone: mobile.replace(/\D/g, '').slice(-10),
        imageUrl: uploadedPhotoUrl || selectedCrop.defaultImage,
        description:
          sanitizeString(description) ||
          `Fresh ${selectedCrop.nameEn} harvest from ${cleanVillage}, ${district}.`,
        idempotencyKey: idempotencyKeyRef.current,
      });

      setPublishedListing(created);
      idempotencyKeyRef.current = makeIdempotencyKey();
    } catch (err) {
      if (err instanceof ApiError && err.details) {
        setErrors((prev) => ({
          ...prev,
          ...(err.details?.nameEn ? { crop: err.details.nameEn } : {}),
          ...(err.details?.quantity ? { quantity: err.details.quantity } : {}),
          ...(err.details?.price ? { price: err.details.price } : {}),
          ...(err.details?.district ? { district: err.details.district } : {}),
          ...(err.details?.village ? { village: err.details.village } : {}),
          ...(err.details?.sellerName ? { sellerName: err.details.sellerName } : {}),
          ...(err.details?.sellerPhone ? { mobile: err.details.sellerPhone } : {}),
        }));
      }
      const message =
        err instanceof Error ? err.message : 'Unable to publish listing. Your form data is preserved.';
      setSubmitError(message);
      showToast(message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (publishedListing) {
    return (
      <div className="min-h-screen pb-24 lg:pb-12">
        <TopBar title="Listing Published / नोंदणी यशस्वी" showBack />
        <main className="max-w-lg mx-auto px-4 py-10">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-5 shadow-sm animate-fade-in">
            <div className="w-16 h-16 mx-auto rounded-full bg-primary-container text-on-primary-container flex items-center justify-center">
              <span className="material-symbols-outlined filled text-4xl">check_circle</span>
            </div>
            <div>
              <h2 className="text-2xl font-extrabold text-primary">Listing Live!</h2>
              <p className="text-sm text-on-surface-variant mt-1">
                तुमचा शेतमाल यशस्वीरित्या प्रकाशित झाला आहे.
              </p>
            </div>
            <div className="bg-surface-container-low rounded-xl p-4 text-sm text-left space-y-1.5 border border-outline-variant/60">
              <div className="flex justify-between">
                <span className="text-on-surface-variant">Produce:</span>
                <strong className="text-on-surface">{publishedListing.nameEn}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-variant">Quantity:</span>
                <strong className="text-on-surface tabular-nums">
                  {publishedListing.quantity} {publishedListing.unit}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-variant">Asking Price:</span>
                <strong className="text-primary tabular-nums">
                  ₹{publishedListing.price.toLocaleString('en-IN')} / {publishedListing.priceUnit}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-on-surface-variant">Location:</span>
                <strong className="text-on-surface">
                  {publishedListing.village}, {publishedListing.district}
                </strong>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => navigate(isAuthenticated ? 'seller' : 'catalog')}
                className="flex-1 h-12 rounded-xl bg-primary text-on-primary text-sm font-bold hover:bg-primary-container"
              >
                {isAuthenticated ? 'Manage in Dashboard' : 'View in Catalog'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPublishedListing(null);
                  setQuantity('');
                  setPrice('');
                  setDescription('');
                  setPhotoPreview(null);
                  setUploadedPhotoUrl('');
                }}
                className="flex-1 h-12 rounded-xl border border-outline text-on-surface text-sm font-semibold hover:bg-surface-container"
              >
                Publish Another
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-36 lg:pb-12">
      <TopBar title="Publish Produce / शेतमाल नोंदणी" showBack />

      <main className="max-w-3xl mx-auto px-4 lg:px-8 py-6">
        {!isAuthenticated && (
          <div className="mb-5 p-4 bg-surface-container-low border border-outline-variant rounded-xl flex items-center justify-between gap-3 text-xs">
            <p className="text-on-surface-variant">
              You can publish as a guest or <strong className="text-on-surface">sign in with OTP</strong> to edit, mark sold, or pause this listing later in your Farmer Dashboard.
            </p>
            <button
              type="button"
              onClick={() => navigate('login')}
              className="px-3 h-9 rounded-lg bg-primary text-on-primary font-semibold shrink-0"
            >
              Sign In
            </button>
          </div>
        )}

        {submitError && (
          <div className="mb-5 p-4 bg-error-container/40 border border-error/40 rounded-xl text-sm text-on-error-container flex items-start gap-2">
            <span className="material-symbols-outlined text-[20px] shrink-0">error</span>
            <span>{submitError}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
          {/* Crop Selection */}
          <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant shadow-sm">
            <label htmlFor="crop-select" className="block text-sm font-semibold text-on-surface mb-2">
              Crop Name / पिकाचे नाव <span className="text-error">*</span>
            </label>
            <select
              id="crop-select"
              value={cropKey}
              onChange={handleCropChange}
              aria-invalid={!!errors.crop}
              className={`w-full h-12 px-3 bg-surface border rounded-lg text-on-surface text-sm ${
                errors.crop ? 'border-error' : 'border-outline-variant focus:border-primary'
              }`}
            >
              <option value="" disabled>
                Select Crop / पीक निवडा
              </option>
              {cropTaxonomy.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.nameEn} / {c.nameMr} ({c.category})
                </option>
              ))}
            </select>
            {errors.crop && (
              <p className="text-xs text-error mt-1 flex items-center gap-1">
                <span className="material-symbols-outlined text-[14px]">error</span>
                {errors.crop}
              </p>
            )}
          </div>

          {/* Quantity + Price */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant shadow-sm">
              <label htmlFor="qty-input" className="block text-sm font-semibold text-on-surface mb-2">
                Quantity Available / उपलब्ध साठा <span className="text-error">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  id="qty-input"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="10000"
                  value={quantity}
                  onChange={(e) => {
                    setQuantity(e.target.value);
                    setErrors((prev) => ({ ...prev, quantity: undefined }));
                  }}
                  placeholder="e.g. 50"
                  aria-invalid={!!errors.quantity}
                  className={`flex-1 min-w-0 h-12 px-3 bg-surface border rounded-lg text-sm tabular-nums ${
                    errors.quantity ? 'border-error' : 'border-outline-variant focus:border-primary'
                  }`}
                />
                <select
                  value={qtyUnit}
                  onChange={(e) => setQtyUnit(e.target.value)}
                  aria-label="Quantity unit"
                  className="w-32 h-12 px-2.5 bg-surface border border-outline-variant rounded-lg text-sm"
                >
                  <option value="Quintal">Quintals</option>
                  <option value="Kg">Kg</option>
                  <option value="Tonne">Tonnes</option>
                  <option value="Dozen">Dozen</option>
                  <option value="Bunches">Bunches</option>
                </select>
              </div>
              {errors.quantity && (
                <p className="text-xs text-error mt-1 flex items-center gap-1">
                  <span className="material-symbols-outlined text-[14px]">error</span>
                  {errors.quantity}
                </p>
              )}
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant shadow-sm">
              <label htmlFor="price-input" className="block text-sm font-semibold text-on-surface mb-2">
                Asking Price / अपेक्षित किंमत <span className="text-error">*</span>
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-on-surface-variant font-bold pointer-events-none">
                    ₹
                  </span>
                  <input
                    id="price-input"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    value={price}
                    onChange={(e) => {
                      setPrice(e.target.value);
                      setErrors((prev) => ({ ...prev, price: undefined }));
                      setPriceWarning('');
                    }}
                    placeholder="Expected rate"
                    aria-invalid={!!errors.price}
                    className={`w-full h-12 pl-8 pr-3 bg-surface border rounded-lg text-sm tabular-nums ${
                      errors.price ? 'border-error' : 'border-outline-variant focus:border-primary'
                    }`}
                  />
                </div>
                <select
                  value={priceUnit}
                  onChange={(e) => setPriceUnit(e.target.value)}
                  aria-label="Price unit"
                  className="w-32 h-12 px-2.5 bg-surface border border-outline-variant rounded-lg text-sm"
                >
                  <option value="Quintal">per Quintal</option>
                  <option value="Kg">per Kg</option>
                  <option value="Dozen">per Dozen</option>
                  <option value="Tonne">per Tonne</option>
                  <option value="Bunch">per Bunch</option>
                </select>
              </div>
              {errors.price ? (
                <p className="text-xs text-error mt-1 flex items-center gap-1">
                  <span className="material-symbols-outlined text-[14px]">error</span>
                  {errors.price}
                </p>
              ) : priceWarning ? (
                <p className="text-xs text-tertiary mt-1 flex items-center gap-1">
                  <span className="material-symbols-outlined text-[14px]">warning</span>
                  {priceWarning}
                </p>
              ) : null}
            </div>
          </div>

          {/* Market Price Intelligence */}
          {selectedCrop && district && (
            <div className="space-y-2">
              {loadingPriceIntel ? (
                <div className="p-4 bg-surface-container-low rounded-xl border border-outline-variant flex items-center gap-3">
                  <LoadingSpinner size="sm" />
                  <span className="text-xs text-on-surface-variant">
                    Checking active market rates...
                  </span>
                </div>
              ) : priceIntel ? (
                <PriceIntelligenceCard
                  data={priceIntel}
                  cropName={selectedCrop.nameEn}
                  unit={priceUnit}
                />
              ) : null}
            </div>
          )}

          {/* Location */}
          <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant shadow-sm space-y-4">
            <h2 className="text-sm font-semibold text-on-surface">
              Location / ठिकाण <span className="text-error">*</span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="district-select" className="block text-xs font-medium text-on-surface-variant mb-1">
                  District / जिल्हा
                </label>
                <select
                  id="district-select"
                  value={district}
                  onChange={(e) => {
                    setDistrict(e.target.value);
                    setErrors((prev) => ({ ...prev, district: undefined }));
                  }}
                  aria-invalid={!!errors.district}
                  className={`w-full h-12 px-3 bg-surface border rounded-lg text-sm ${
                    errors.district ? 'border-error' : 'border-outline-variant focus:border-primary'
                  }`}
                >
                  <option value="" disabled>
                    Select District / जिल्हा निवडा
                  </option>
                  {districtOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                {errors.district && <p className="text-xs text-error mt-1">{errors.district}</p>}
              </div>
              <div>
                <label htmlFor="village-input" className="block text-xs font-medium text-on-surface-variant mb-1">
                  Village / गाव
                </label>
                <input
                  id="village-input"
                  type="text"
                  value={village}
                  onChange={(e) => {
                    setVillage(e.target.value);
                    setErrors((prev) => ({ ...prev, village: undefined }));
                  }}
                  placeholder="Enter village name / गावाचे नाव"
                  aria-invalid={!!errors.village}
                  className={`w-full h-12 px-3 bg-surface border rounded-lg text-sm ${
                    errors.village ? 'border-error' : 'border-outline-variant focus:border-primary'
                  }`}
                />
                {errors.village && <p className="text-xs text-error mt-1">{errors.village}</p>}
              </div>
            </div>
          </div>

          {/* Seller Details */}
          <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant shadow-sm space-y-4">
            <h2 className="text-sm font-semibold text-on-surface">
              Seller Details / शेतकरी तपशील <span className="text-error">*</span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="seller-name" className="block text-xs font-medium text-on-surface-variant mb-1">
                  Seller Name / शेतकऱ्याचे नाव
                </label>
                <input
                  id="seller-name"
                  type="text"
                  value={sellerName}
                  onChange={(e) => {
                    setSellerName(e.target.value);
                    setErrors((prev) => ({ ...prev, sellerName: undefined }));
                  }}
                  placeholder="Full name / संपूर्ण नाव"
                  aria-invalid={!!errors.sellerName}
                  className={`w-full h-12 px-3 bg-surface border rounded-lg text-sm ${
                    errors.sellerName ? 'border-error' : 'border-outline-variant focus:border-primary'
                  }`}
                />
                {errors.sellerName && <p className="text-xs text-error mt-1">{errors.sellerName}</p>}
              </div>
              <div>
                <label htmlFor="seller-mobile" className="block text-xs font-medium text-on-surface-variant mb-1">
                  Mobile Number / मोबाईल नंबर
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-on-surface-variant text-sm font-medium pointer-events-none">
                    +91
                  </span>
                  <input
                    id="seller-mobile"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={mobile}
                    onChange={(e) => {
                      setMobile(e.target.value.replace(/\D/g, '').slice(0, 10));
                      setErrors((prev) => ({ ...prev, mobile: undefined }));
                    }}
                    placeholder="9876543210"
                    aria-invalid={!!errors.mobile}
                    className={`w-full h-12 pl-12 pr-3 bg-surface border rounded-lg text-sm tabular-nums ${
                      errors.mobile ? 'border-error' : 'border-outline-variant focus:border-primary'
                    }`}
                  />
                </div>
                {errors.mobile && <p className="text-xs text-error mt-1">{errors.mobile}</p>}
              </div>
            </div>
          </div>

          {/* Photo Upload */}
          <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant shadow-sm space-y-2">
            <span className="block text-sm font-semibold text-on-surface">
              Produce Photo / पिकाचा फोटो
              <span className="text-xs font-normal text-on-surface-variant ml-1">(Optional)</span>
            </span>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={isUploadingPhoto}
              onClick={() => fileRef.current?.click()}
              className="w-full border-2 border-dashed border-outline-variant rounded-xl p-6 text-center hover:border-primary transition-colors bg-surface flex flex-col items-center justify-center disabled:opacity-60"
            >
              {photoPreview ? (
                <div className="space-y-2">
                  <img
                    src={photoPreview}
                    alt="Uploaded produce preview"
                    className="w-40 h-28 object-cover rounded-lg mx-auto border border-outline-variant shadow-sm"
                  />
                  <span className="text-xs font-semibold text-primary">
                    {isUploadingPhoto
                      ? 'Uploading photo securely...'
                      : uploadedPhotoUrl
                      ? 'Uploaded — click to replace'
                      : 'Click to retry upload'}
                  </span>
                </div>
              ) : (
                <>
                  <div className="w-12 h-12 bg-primary-container text-on-primary-container rounded-full flex items-center justify-center mb-3">
                    <span className="material-symbols-outlined text-2xl">photo_camera</span>
                  </div>
                  <p className="text-sm font-medium text-on-surface">
                    Click to upload photo / फोटो अपलोड करा
                  </p>
                  <p className="text-xs text-on-surface-variant mt-1">
                    JPG, PNG, WebP · Max 5 MB
                  </p>
                </>
              )}
            </button>
            {photoError && (
              <p className="text-xs text-error flex items-center gap-1">
                <span className="material-symbols-outlined text-[14px]">warning</span>
                {photoError}
              </p>
            )}
          </div>

          {/* Organic + Description */}
          <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant shadow-sm space-y-4">
            <label className="flex items-center justify-between gap-3 cursor-pointer p-1">
              <div>
                <span className="block text-sm font-semibold text-on-surface">
                  Organic Produce (Seller-reported) / सेंद्रिय शेतमाल
                </span>
                <span className="text-xs text-on-surface-variant">
                  Lists in the Organic category for buyers searching pesticide-free crops
                </span>
              </div>
              <input
                type="checkbox"
                checked={isOrganic}
                onChange={(e) => setIsOrganic(e.target.checked)}
                className="w-5 h-5 accent-primary"
              />
            </label>
            <div>
              <label htmlFor="desc-input" className="block text-sm font-semibold text-on-surface mb-1.5">
                Optional Description / अधिक माहिती
              </label>
              <textarea
                id="desc-input"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Quality notes, harvest date, storage conditions..."
                maxLength={500}
                className="w-full p-3 bg-surface border border-outline-variant rounded-lg text-sm resize-none"
              />
              <p className="text-[11px] text-on-surface-variant text-right mt-0.5">
                {description.length}/500
              </p>
            </div>
          </div>

          {/* Sticky Submit Bar */}
          <div className="fixed bottom-[64px] left-0 right-0 lg:static bg-surface/95 lg:bg-transparent backdrop-blur-md lg:backdrop-blur-none px-4 lg:px-0 py-3 lg:py-0 border-t lg:border-t-0 border-outline-variant z-30">
            <div className="max-w-3xl mx-auto">
              <button
                type="submit"
                disabled={isSubmitting || isUploadingPhoto}
                className="w-full h-12 bg-primary text-on-primary font-bold rounded-xl shadow-md hover:bg-primary-container transition-colors flex items-center justify-center gap-2 text-sm lg:text-base disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-[20px]">
                      progress_activity
                    </span>
                    <span>Publishing... / प्रकाशित होत आहे...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined">check_circle</span>
                    <span>Publish Listing / शेतमाल प्रकाशित करा</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </main>
    </div>
  );
};
