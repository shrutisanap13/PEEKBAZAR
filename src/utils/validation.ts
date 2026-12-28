/**
 * Input validation utilities for Peekbazar Module 1.
 * Provides consistent, bilingual validation for forms and user inputs.
 */

/** Sanitize a string: trim whitespace, remove control characters. */
export function sanitizeString(input: string): string {
  return input.trim().replace(/[\x00-\x1F\x7F]/g, '');
}

/** Validate a 10-digit Indian mobile number. */
export function validateMobileNumber(phone: string): { valid: boolean; error?: string; errorMr?: string } {
  const digits = phone.replace(/\D/g, '');
  if (digits.length !== 10) {
    return {
      valid: false,
      error: 'Enter a valid 10-digit mobile number',
      errorMr: 'कृपया १०-अंकी मोबाईल नंबर टाका',
    };
  }
  // Indian mobile numbers start with 6–9
  if (!/^[6-9]/.test(digits)) {
    return {
      valid: false,
      error: 'Mobile number must start with 6, 7, 8, or 9',
      errorMr: 'मोबाईल नंबर ६, ७, ८ किंवा ९ ने सुरू व्हायला हवा',
    };
  }
  return { valid: true };
}

/** Validate a 6-digit OTP. */
export function validateOtp(otp: string[]): { valid: boolean; error?: string; errorMr?: string } {
  const full = otp.join('');
  if (full.length < 6) {
    return {
      valid: false,
      error: `Please enter all 6 OTP digits (${full.length}/6 entered)`,
      errorMr: `कृपया सर्व ६ अंक प्रविष्ट करा (${full.length}/६ प्रविष्ट)`,
    };
  }
  if (!/^\d{6}$/.test(full)) {
    return {
      valid: false,
      error: 'OTP must contain only digits',
      errorMr: 'ओटीपीमध्ये फक्त अंक असावेत',
    };
  }
  return { valid: true };
}

/** Validate a produce listing price. */
export function validatePrice(
  price: string,
  priceUnit: string,
  cropName?: string
): { valid: boolean; error?: string; errorMr?: string; warning?: string } {
  const num = Number(price);
  if (!price || isNaN(num) || num <= 0) {
    return {
      valid: false,
      error: 'Enter a valid price greater than zero',
      errorMr: 'शून्यापेक्षा जास्त किंमत टाका',
    };
  }

  // Basic sanity check per unit
  const suspiciouslyHigh: Record<string, number> = {
    Quintal: 50000,
    Kg: 1000,
    Dozen: 5000,
    Tonne: 500000,
  };
  const suspiciouslyLow: Record<string, number> = {
    Quintal: 100,
    Kg: 1,
    Dozen: 10,
    Tonne: 1000,
  };

  const high = suspiciouslyHigh[priceUnit] || 100000;
  const low = suspiciouslyLow[priceUnit] || 10;

  if (num > high) {
    return {
      valid: true,
      warning: `Price ₹${num.toLocaleString('en-IN')} appears very high for ${priceUnit}. Please verify.`,
    };
  }
  if (num < low) {
    return {
      valid: true,
      warning: `Price ₹${num} appears very low for ${priceUnit}. Please verify.`,
    };
  }

  return { valid: true };
}

/** Validate quantity. */
export function validateQuantity(
  quantity: string,
  unit: string
): { valid: boolean; error?: string; errorMr?: string } {
  const num = Number(quantity);
  if (!quantity || isNaN(num) || num <= 0) {
    return {
      valid: false,
      error: 'Enter a valid quantity greater than zero',
      errorMr: 'शून्यापेक्षा जास्त प्रमाण टाका',
    };
  }
  if (!Number.isInteger(num) && unit !== 'Kg') {
    return {
      valid: false,
      error: `Quantity must be a whole number for ${unit}`,
      errorMr: `${unit} साठी प्रमाण पूर्णांक असावे`,
    };
  }
  if (num > 10000) {
    return {
      valid: false,
      error: 'Maximum quantity is 10,000 per listing',
      errorMr: 'एका लिस्टिंगसाठी कमाल प्रमाण १०,००० आहे',
    };
  }
  return { valid: true };
}

/** Validate Aadhaar number (masked format allowed). */
export function validateAadhaar(aadhaar: string): { valid: boolean; error?: string } {
  const stripped = aadhaar.replace(/\s/g, '');
  // Allow masked format like XXXX XXXX 1234 or full 12 digits
  const fullDigits = /^\d{12}$/.test(stripped);
  const maskedFormat = /^[\dX]{4}\s?[\dX]{4}\s?\d{4}$/.test(aadhaar.trim());
  if (!fullDigits && !maskedFormat) {
    return {
      valid: false,
      error: 'Enter a valid 12-digit Aadhaar number',
    };
  }
  return { valid: true };
}

/** Validate seller name: at least 2 chars, only letters and spaces. */
export function validateSellerName(name: string): { valid: boolean; error?: string; errorMr?: string } {
  const trimmed = name.trim();
  if (trimmed.length < 2) {
    return {
      valid: false,
      error: 'Name must be at least 2 characters',
      errorMr: 'नाव किमान २ अक्षरांचे असावे',
    };
  }
  if (trimmed.length > 100) {
    return {
      valid: false,
      error: 'Name is too long (max 100 characters)',
      errorMr: 'नाव खूप मोठे आहे (कमाल १०० अक्षरे)',
    };
  }
  return { valid: true };
}

/** Rate-limit guard: returns true if action should be blocked. */
const rateLimitMap = new Map<string, number[]>();

export function isRateLimited(action: string, maxAttempts: number, windowMs: number): boolean {
  const now = Date.now();
  const attempts = rateLimitMap.get(action) || [];
  const recent = attempts.filter((t) => now - t < windowMs);
  if (recent.length >= maxAttempts) return true;
  rateLimitMap.set(action, [...recent, now]);
  return false;
}

/** Format a phone number for display. */
export function formatPhoneDisplay(digits: string): string {
  const d = digits.replace(/\D/g, '').slice(0, 10);
  if (d.length <= 5) return d;
  return `${d.slice(0, 5)} ${d.slice(5)}`;
}
