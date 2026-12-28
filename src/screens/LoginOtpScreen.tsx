/**
 * LoginOtpScreen — Module 1: Authentication & OTP Verification
 * Integrated with real backend endpoints: POST /api/auth/otp/request and /api/auth/otp/verify.
 */
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { TopBar } from '../components/TopBar';
import { useApp } from '../context/AppContext';
import { AccountRole } from '../types';
import { ApiError } from '../services/api';
import {
  validateMobileNumber,
  validateOtp,
  formatPhoneDisplay,
  sanitizeString,
} from '../utils/validation';

const OTP_LENGTH = 6;

export const LoginOtpScreen: React.FC = () => {
  const { requestOtp, verifyOtp, isAuthenticated, user, logout, showToast } = useApp();

  const [role, setRole] = useState<AccountRole>('farmer');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [timer, setTimer] = useState(0);
  const [sandboxOtp, setSandboxOtp] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState('');
  const [otpError, setOtpError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Countdown timer driven by server cooldown
  useEffect(() => {
    if (step !== 'otp' || timer <= 0) return;
    const id = window.setInterval(() => setTimer((t) => Math.max(0, t - 1)), 1000);
    return () => window.clearInterval(id);
  }, [step, timer]);

  useEffect(() => {
    if (step === 'otp') {
      window.setTimeout(() => inputRefs.current[0]?.focus(), 100);
    }
  }, [step]);

  const handlePhoneChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = sanitizeString(e.target.value.replace(/\D/g, '')).slice(0, 10);
      setPhone(val);
      if (phoneError) setPhoneError('');
    },
    [phoneError]
  );

  const handleSendOtp = async () => {
    const validation = validateMobileNumber(phone);
    if (!validation.valid) {
      setPhoneError(validation.error || 'Invalid phone number');
      return;
    }

    setIsSending(true);
    setPhoneError('');
    try {
      const res = await requestOtp(phone, role);
      setStep('otp');
      setTimer(res.resendCooldownSeconds);
      setOtpError('');
      setOtp(Array(OTP_LENGTH).fill(''));
      if (res.deliveryMode === 'sandbox' && res.devOtp) {
        setSandboxOtp(res.devOtp);
        showToast(
          `OTP generated (dev sandbox): ${res.devOtp}`,
          'info'
        );
      } else {
        setSandboxOtp(null);
        showToast(`OTP sent to +91 ${formatPhoneDisplay(phone)}`, 'info');
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Unable to send OTP. Please check your connection.';
      setPhoneError(msg);
      showToast(msg, 'error');
    } finally {
      setIsSending(false);
    }
  };

  const handleOtpChange = useCallback(
    (index: number, value: string) => {
      const digit = value.replace(/\D/g, '').slice(-1);
      setOtp((prev) => {
        const next = [...prev];
        next[index] = digit;
        return next;
      });
      if (otpError) setOtpError('');
      if (digit && index < OTP_LENGTH - 1) {
        window.setTimeout(() => inputRefs.current[index + 1]?.focus(), 0);
      }
    },
    [otpError]
  );

  const handleOtpKeyDown = useCallback(
    (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Backspace' && !otp[index] && index > 0) {
        inputRefs.current[index - 1]?.focus();
      } else if (e.key === 'ArrowLeft' && index > 0) {
        inputRefs.current[index - 1]?.focus();
      } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
        inputRefs.current[index + 1]?.focus();
      }
    },
    [otp]
  );

  const handleOtpPaste = useCallback((e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (pasted.length > 0) {
      const next = Array(OTP_LENGTH).fill('');
      pasted.split('').forEach((digit, i) => {
        next[i] = digit;
      });
      setOtp(next);
      setOtpError('');
      const focusIdx = Math.min(pasted.length, OTP_LENGTH - 1);
      window.setTimeout(() => inputRefs.current[focusIdx]?.focus(), 0);
    }
  }, []);

  const handleVerify = async () => {
    const validation = validateOtp(otp);
    if (!validation.valid) {
      setOtpError(validation.error || 'Invalid OTP');
      return;
    }

    setIsVerifying(true);
    setOtpError('');
    try {
      await verifyOtp(phone, otp.join(''));
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Verification failed. Please try again.';
      setOtpError(msg);
      showToast(msg, 'error');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async () => {
    if (timer > 0 || isSending) return;
    await handleSendOtp();
  };

  const formatTimer = (secs: number): string => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen pb-24 lg:pb-10 bg-background">
      <TopBar title="Peekbazar" subtitle="Login & OTP Verification / लॉगिन" showBrandLogo />

      <main className="max-w-md mx-auto px-4 pt-6 pb-8">
        {isAuthenticated && (
          <div className="mb-4 p-4 bg-secondary-container/40 border border-secondary/30 rounded-2xl flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-on-surface-variant">Signed in as</p>
              <p className="text-sm font-bold text-on-surface truncate">
                {user.name} ({user.role})
              </p>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="px-3 h-9 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs font-semibold text-error hover:bg-error-container/30 shrink-0"
            >
              Sign out
            </button>
          </div>
        )}

        <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-6 shadow-sm space-y-6">
          {/* Brand Header */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <img
                src="/peekbazar-logo.png"
                alt="Peekbazar"
                className="w-14 h-14 object-contain rounded-xl bg-surface-container-low p-1 shrink-0"
              />
              <div>
                <h1 className="text-2xl font-bold text-on-background leading-tight">
                  Welcome to Peekbazar
                </h1>
                <p className="text-base font-semibold text-primary">
                  पीकबाजार मध्ये स्वागत आहे
                </p>
              </div>
            </div>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Sign in with your mobile number to publish produce, manage listings, and sync your watchlist.
            </p>
          </div>

          {/* Account Type Selector */}
          <fieldset>
            <legend className="block text-xs font-semibold text-on-surface-variant mb-2">
              Select Account Type / खाते प्रकार निवडा
            </legend>
            <div className="grid grid-cols-2 gap-2 p-1 bg-surface-container rounded-xl">
              {(
                [
                  {
                    role: 'farmer' as AccountRole,
                    label: 'Farmer',
                    labelMr: 'शेतकरी',
                    icon: 'agriculture',
                  },
                  {
                    role: 'buyer' as AccountRole,
                    label: 'Buyer',
                    labelMr: 'खरेदीदार',
                    icon: 'shopping_cart',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.role}
                  type="button"
                  onClick={() => setRole(opt.role)}
                  aria-pressed={role === opt.role}
                  className={`flex items-center justify-center gap-1.5 h-11 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    role === opt.role
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'text-on-surface-variant hover:bg-surface-container-high'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[19px] ${role === opt.role ? 'filled' : ''}`}
                    aria-hidden="true"
                  >
                    {opt.icon}
                  </span>
                  <span>
                    {opt.label} / {opt.labelMr}
                  </span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setRole(role === 'admin' ? 'farmer' : 'admin')}
              className={`mt-2 w-full h-9 rounded-lg text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                role === 'admin'
                  ? 'bg-inverse-surface text-inverse-on-surface'
                  : 'text-on-surface-variant hover:text-primary'
              }`}
            >
              {role === 'admin'
                ? '✓ Admin Mode (Authorized numbers only)'
                : 'Authorized Admin Sign-In →'}
            </button>
          </fieldset>

          {/* Step 1: Phone Input */}
          {step === 'phone' && (
            <form
              className="space-y-5"
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendOtp();
              }}
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="phone-input"
                  className="block text-xs font-semibold text-on-background"
                >
                  Mobile Number / मोबाईल नंबर <span className="text-error">*</span>
                </label>
                <div
                  className={`flex rounded-xl border overflow-hidden transition-shadow focus-within:ring-2 focus-within:ring-primary/30 ${
                    phoneError
                      ? 'border-error focus-within:ring-error/30'
                      : 'border-outline-variant focus-within:border-primary'
                  } bg-surface`}
                >
                  <div className="flex items-center px-3.5 bg-surface-container text-on-surface-variant border-r border-outline-variant text-sm font-bold shrink-0">
                    +91
                  </div>
                  <input
                    id="phone-input"
                    type="tel"
                    inputMode="numeric"
                    maxLength={11}
                    value={formatPhoneDisplay(phone)}
                    onChange={handlePhoneChange}
                    placeholder="Enter 10-digit number"
                    autoComplete="tel-national"
                    aria-describedby="phone-hint"
                    aria-invalid={!!phoneError}
                    className="w-full h-12 px-3.5 bg-transparent text-on-background placeholder:text-outline focus:outline-none text-sm font-medium tabular-nums"
                  />
                </div>
                {phoneError ? (
                  <p className="text-xs text-error font-medium flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">error</span>
                    {phoneError}
                  </p>
                ) : (
                  <p id="phone-hint" className="text-[11px] text-on-surface-variant">
                    A single-use 6-digit OTP expires in 5 minutes. / सुरक्षित पडताळणीसाठी ६-अंकी ओटीपी पाठवला जाईल.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isSending}
                className="w-full h-12 rounded-full bg-primary text-on-primary text-sm font-bold shadow-sm hover:bg-primary-container transition-colors flex items-center justify-center gap-2 disabled:opacity-70 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                {isSending ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-[20px]">
                      progress_activity
                    </span>
                    <span>Sending OTP...</span>
                  </>
                ) : (
                  <>
                    <span>Send OTP / ओटीपी पाठवा</span>
                    <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* Step 2: OTP Entry */}
          {step === 'otp' && (
            <form
              className="space-y-5 animate-fade-in"
              onSubmit={(e) => {
                e.preventDefault();
                void handleVerify();
              }}
            >
              <div className="bg-surface-container-low p-4 rounded-xl flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-on-surface-variant">OTP sent to / ओटीपी पाठवला</p>
                  <p className="text-base font-bold text-on-background tabular-nums">
                    +91 {formatPhoneDisplay(phone)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStep('phone');
                    setOtp(Array(OTP_LENGTH).fill(''));
                    setOtpError('');
                    setSandboxOtp(null);
                  }}
                  className="text-primary text-xs font-semibold hover:underline"
                >
                  Change / बदला
                </button>
              </div>

              {sandboxOtp && (
                <div className="bg-primary-fixed/40 border border-primary/30 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-bold text-on-primary-fixed block">
                      Dev Sandbox OTP (no SMS gateway configured)
                    </span>
                    <span className="text-on-surface-variant tabular-nums font-semibold">
                      Code: {sandboxOtp}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOtp(sandboxOtp.split(''));
                      setOtpError('');
                    }}
                    className="px-2.5 h-8 rounded-lg bg-primary text-on-primary font-semibold shrink-0"
                  >
                    Fill
                  </button>
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-on-background">
                  Enter 6-digit OTP / ६-अंकी ओटीपी प्रविष्ट करा
                </label>
                <div
                  className="grid grid-cols-6 gap-2"
                  role="group"
                  aria-label="6-digit OTP input"
                  onPaste={handleOtpPaste}
                >
                  {otp.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      pattern="\d*"
                      maxLength={1}
                      value={digit}
                      onChange={(e) => handleOtpChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      aria-label={`OTP digit ${idx + 1} of ${OTP_LENGTH}`}
                      autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                      className={`h-12 text-center text-lg font-bold bg-surface rounded-xl transition-colors focus:outline-none tabular-nums ${
                        otpError
                          ? 'border-2 border-error focus:ring-2 focus:ring-error/30'
                          : digit
                          ? 'border-2 border-primary focus:ring-2 focus:ring-primary/30'
                          : 'border border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/30'
                      }`}
                    />
                  ))}
                </div>

                {otpError && (
                  <p className="text-xs text-error font-medium flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">error</span>
                    {otpError}
                  </p>
                )}

                <div className="flex justify-between items-center text-xs pt-1">
                  <span className="text-on-surface-variant tabular-nums">
                    {timer > 0
                      ? `Resend in ${formatTimer(timer)}`
                      : 'Ready to resend'}
                  </span>
                  <button
                    type="button"
                    disabled={timer > 0 || isSending}
                    onClick={() => void handleResend()}
                    className="text-primary font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:underline"
                  >
                    Resend OTP / पुन्हा पाठवा
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isVerifying || otp.join('').length < OTP_LENGTH}
                className="w-full h-12 rounded-full bg-primary text-on-primary text-sm font-bold shadow-sm hover:bg-primary-container transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {isVerifying ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-[20px]">
                      progress_activity
                    </span>
                    <span>Verifying... / पडताळणी होत आहे...</span>
                  </>
                ) : (
                  <>
                    <span>Verify & Login / पडताळणी करा</span>
                    <span className="material-symbols-outlined text-[20px]">check_circle</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* Security Footer */}
          <div className="border-t border-outline-variant/40 pt-5 space-y-2">
            <div className="flex items-center justify-center gap-4 text-on-surface-variant">
              <div className="flex items-center gap-1 text-xs font-medium">
                <span className="material-symbols-outlined text-[15px] text-primary">lock</span>
                <span>Hashed OTP</span>
              </div>
              <div className="flex items-center gap-1 text-xs font-medium">
                <span className="material-symbols-outlined text-[15px] text-primary">verified_user</span>
                <span>HttpOnly Session</span>
              </div>
              <div className="flex items-center gap-1 text-xs font-medium">
                <span className="material-symbols-outlined text-[15px] text-primary">shield</span>
                <span>Rate-Limited</span>
              </div>
            </div>
            <p className="text-[11px] text-on-surface-variant/85 leading-relaxed text-center">
              Phone numbers are stored securely and masked in logs. Seeded test accounts: Farmer{' '}
              <span className="font-semibold tabular-nums">9876543212</span> · Buyer{' '}
              <span className="font-semibold tabular-nums">9876543210</span> · Admin{' '}
              <span className="font-semibold tabular-nums">9800000001</span>.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
