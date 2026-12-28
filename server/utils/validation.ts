export const ALLOWED_CATEGORIES = [
  'Vegetables',
  'Fruits',
  'Grains',
  'Spices & Cash Crops',
  'Organic',
] as const;

export const ALLOWED_UNITS = ['Quintal', 'Kg', 'Tonne', 'Dozen', 'Bunches'] as const;
export const ALLOWED_PRICE_UNITS = ['Quintal', 'Kg', 'Tonne', 'Dozen', 'Bunch'] as const;
export const ALLOWED_LISTING_STATUSES = [
  'active',
  'sold',
  'expired',
  'inactive',
  'pending',
  'removed',
] as const;

export const ALLOWED_REPORT_REASONS = [
  'fake_listing',
  'wrong_price',
  'wrong_contact',
  'spam',
  'offensive',
  'already_sold',
  'other',
] as const;

export type ListingStatus = (typeof ALLOWED_LISTING_STATUSES)[number];

export function sanitizeText(value: unknown, maxLen = 500): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/<[^>]*>/g, '') // Strip HTML tags to prevent stored XSS
    .trim()
    .slice(0, maxLen);
}

export function normalizeIndianPhone(input: unknown): { valid: boolean; e164: string; error?: string } {
  if (typeof input !== 'string') {
    return { valid: false, e164: '', error: 'Mobile number is required' };
  }
  let digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length !== 10 || !/^[6-9]\d{9}$/.test(digits)) {
    return {
      valid: false,
      e164: '',
      error: 'Enter a valid 10-digit Indian mobile number starting with 6–9',
    };
  }
  return { valid: true, e164: `+91${digits}` };
}

export function validateOtpCode(input: unknown): { valid: boolean; code: string; error?: string } {
  if (typeof input !== 'string') {
    return { valid: false, code: '', error: 'OTP must be a 6-digit code' };
  }
  const code = input.trim();
  if (!/^\d{6}$/.test(code)) {
    return { valid: false, code: '', error: 'OTP must be exactly 6 numeric digits' };
  }
  return { valid: true, code };
}

export function validateSafeImageUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !url.trim()) return '';
  const trimmed = url.trim();
  // Allow same-origin uploaded images
  if (trimmed.startsWith('/api/uploads/') && !trimmed.includes('..')) {
    return trimmed;
  }
  // Allow https/http URLs only (reject javascript:, data:text/html, etc.)
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.slice(0, 1024);
    }
  } catch {
    return null;
  }
  return null;
}

export function validateCreateListingInput(body: Record<string, unknown>): {
  valid: boolean;
  errors: Record<string, string>;
  data?: {
    cropId: string | null;
    nameEn: string;
    nameMr: string;
    category: (typeof ALLOWED_CATEGORIES)[number];
    district: string;
    village: string;
    quantity: number;
    unit: string;
    price: number;
    priceUnit: string;
    grade: string;
    isOrganic: boolean;
    sellerName: string;
    sellerNameMr: string;
    sellerPhone: string;
    imageUrl: string;
    description: string;
    idempotencyKey: string | null;
  };
} {
  const errors: Record<string, string> = {};

  const nameEn = sanitizeText(body.nameEn, 120);
  if (nameEn.length < 2) {
    errors.nameEn = 'Crop name must be at least 2 characters';
  }

  const nameMr = sanitizeText(body.nameMr, 120) || nameEn;

  const isOrganic = Boolean(body.isOrganic);
  const rawCategory = sanitizeText(body.category, 60);
  const category = (ALLOWED_CATEGORIES as readonly string[]).includes(rawCategory)
    ? (rawCategory as (typeof ALLOWED_CATEGORIES)[number])
    : isOrganic
    ? 'Organic'
    : 'Vegetables';

  const district = sanitizeText(body.district, 80);
  if (district.length < 2) {
    errors.district = 'District is required';
  }

  const village = sanitizeText(body.village, 80);
  if (village.length < 2) {
    errors.village = 'Village name is required';
  }

  const quantity = Number(body.quantity);
  const unit = sanitizeText(body.unit, 20) || 'Quintal';
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 10000) {
    errors.quantity = 'Quantity must be between 1 and 10,000';
  } else if (!(ALLOWED_UNITS as readonly string[]).includes(unit)) {
    errors.unit = 'Unsupported quantity unit';
  } else if (unit !== 'Kg' && !Number.isInteger(quantity)) {
    errors.quantity = `Quantity must be a whole number for ${unit}`;
  }

  const price = Number(body.price);
  const priceUnit = sanitizeText(body.priceUnit, 20) || unit.replace(/s$/, '');
  if (!Number.isFinite(price) || price <= 0 || price > 10_000_000) {
    errors.price = 'Price must be a valid positive amount';
  } else if (!(ALLOWED_PRICE_UNITS as readonly string[]).includes(priceUnit)) {
    errors.priceUnit = 'Unsupported price unit';
  }

  const sellerName = sanitizeText(body.sellerName, 100);
  if (sellerName.length < 2) {
    errors.sellerName = 'Seller name must be at least 2 characters';
  }
  const sellerNameMr = sanitizeText(body.sellerNameMr, 100) || sellerName;

  const phoneResult = normalizeIndianPhone(body.sellerPhone);
  if (!phoneResult.valid) {
    errors.sellerPhone = phoneResult.error || 'Invalid seller mobile number';
  }

  const safeImageUrl = validateSafeImageUrl(body.imageUrl);
  if (safeImageUrl === null) {
    errors.imageUrl = 'Invalid image URL';
  }

  const grade = sanitizeText(body.grade, 60) || (isOrganic ? 'Grade A Organic' : 'Grade A');
  const description = sanitizeText(body.description, 500);
  const cropId = typeof body.cropId === 'string' && /^crop-[a-z0-9-]+$/.test(body.cropId)
    ? body.cropId
    : null;

  const rawKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
  const idempotencyKey =
    rawKey && /^[a-zA-Z0-9_-]{8,100}$/.test(rawKey) ? rawKey : null;

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    data: {
      cropId,
      nameEn,
      nameMr,
      category: isOrganic && rawCategory === '' ? 'Organic' : category,
      district,
      village,
      quantity,
      unit,
      price,
      priceUnit,
      grade,
      isOrganic,
      sellerName,
      sellerNameMr,
      sellerPhone: phoneResult.e164,
      imageUrl: safeImageUrl || '',
      description,
      idempotencyKey,
    },
  };
}

export function validateStatusTransition(
  current: string,
  next: string,
  isPrivileged: boolean
): boolean {
  if (!(ALLOWED_LISTING_STATUSES as readonly string[]).includes(next)) return false;
  if (current === next) return true;
  if (isPrivileged) return true;

  // Owner allowed transitions
  const ownerMap: Record<string, string[]> = {
    active: ['sold', 'inactive', 'expired', 'removed'],
    sold: ['active', 'removed'],
    inactive: ['active', 'removed'],
    expired: ['active', 'removed'],
    pending: ['removed'],
    removed: [],
  };
  return (ownerMap[current] || []).includes(next);
}

/** Detect image MIME type from magic bytes instead of trusting client header. */
export function detectImageMagicType(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: '.png' };
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: '.webp' };
  }
  return null;
}

/** Detect PDF or image MIME type from magic bytes for scheme documents. */
export function detectDocumentMagicType(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mime: 'application/pdf', ext: '.pdf' };
  }
  return detectImageMagicType(buf);
}

/** Validate and mask a 12-digit Indian Aadhaar number (never returns raw digits for storage). */
export function validateAndMaskAadhaar(input: unknown): {
  valid: boolean;
  masked: string;
  normalized: string;
  error?: string;
} {
  if (typeof input !== 'string') {
    return { valid: false, masked: '', normalized: '', error: 'Aadhaar number is required' };
  }
  const digits = input.replace(/\D/g, '');
  if (!/^[2-9]\d{11}$/.test(digits)) {
    return {
      valid: false,
      masked: '',
      normalized: '',
      error: 'Enter a valid 12-digit Aadhaar number (cannot start with 0 or 1)',
    };
  }
  return {
    valid: true,
    normalized: digits,
    masked: `XXXX XXXX ${digits.slice(-4)}`,
  };
}
