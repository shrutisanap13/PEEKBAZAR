/**
 * Typed REST API client for Peekbazar Module 1.
 * Communicates with the real Express + SQLite backend under /api.
 */

import type {
  AccountRole,
  NotificationItem,
  OrderRecord,
  ProduceCategory,
  ProduceListing,
  UserProfile,
} from '../types';

const TOKEN_STORAGE_KEY = 'peekbazar_auth_token_v1';
const SESSION_ID_KEY = 'peekbazar_session_id_v1';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: Record<string, string>;

  constructor(status: number, code: string, message: string, details?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function getOrCreateSessionId(): string {
  try {
    let id = sessionStorage.getItem(SESSION_ID_KEY);
    if (!id) {
      id = `sid-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(SESSION_ID_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs = 15_000, headers, ...rest } = options;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  const token = getAuthToken();
  const sessionId = getOrCreateSessionId();
  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has('Content-Type') && rest.body && typeof rest.body === 'string') {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }
  if (sessionId) {
    mergedHeaders.set('X-Session-Id', sessionId);
  }

  try {
    const res = await fetch(`/api${path}`, {
      ...rest,
      headers: mergedHeaders,
      credentials: 'include',
      signal: rest.signal || controller.signal,
    });

    const isJson = res.headers.get('content-type')?.includes('application/json');
    const payload = isJson ? await res.json() : null;

    if (!res.ok) {
      const errObj = payload?.error;
      throw new ApiError(
        res.status,
        errObj?.code || 'REQUEST_FAILED',
        errObj?.message || `Request failed with status ${res.status}`,
        errObj?.details
      );
    }
    return payload as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(408, 'TIMEOUT', 'Request timed out. Please check your connection and try again.');
    }
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach server. Please ensure the backend API is running.');
  } finally {
    window.clearTimeout(timer);
  }
}

export interface CropTaxonomy {
  id: string;
  slug: string;
  nameEn: string;
  nameMr: string;
  category: Exclude<ProduceCategory, 'All'>;
  defaultUnit: string;
  defaultPriceUnit: string;
  defaultImage: string;
  aliases: string;
}

export interface TaxonomyResponse {
  crops: CropTaxonomy[];
  districts: string[];
  villages: string[];
  villagesByDistrict: Record<string, string[]>;
}

export interface ListingsQuery {
  q?: string;
  district?: string;
  village?: string;
  category?: string;
  grade?: string;
  sort?: 'newest' | 'price-asc' | 'price-desc' | 'views-desc';
  page?: number;
  limit?: number;
}

export interface ListingsResponse {
  items: ProduceListing[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
  activeTotal: number;
}

export interface MyListingsResponse {
  items: ProduceListing[];
  stats: {
    activeCount: number;
    soldCount: number;
    inactiveCount: number;
    totalViews: number;
    totalCalls: number;
    estimatedValue: number;
  };
}

export interface OtpRequestResponse {
  challengeId: string;
  maskedPhone: string;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
  deliveryMode: 'sandbox' | 'sms';
  devOtp?: string;
}

export interface OtpVerifyResponse {
  token: string;
  expiresAt: string;
  user: UserProfile & { id: string; village?: string; district?: string };
}

export interface CreateListingPayload {
  cropId?: string | null;
  nameEn: string;
  nameMr: string;
  category: Exclude<ProduceCategory, 'All'>;
  district: string;
  village: string;
  quantity: number;
  unit: string;
  price: number;
  priceUnit: string;
  grade?: string;
  isOrganic?: boolean;
  sellerName: string;
  sellerNameMr?: string;
  sellerPhone: string;
  imageUrl?: string;
  description?: string;
  idempotencyKey?: string;
}

export interface PriceIntelligenceResponse {
  suggestedMinPrice: number;
  suggestedMaxPrice: number;
  marketTrend: 'rising' | 'stable' | 'falling';
  trendPercent: number;
  insight: string;
  insightMr: string;
  confidence: 'high' | 'medium' | 'low';
  source: 'gemini' | 'marketplace_db';
}

export interface SearchSuggestionsResponse {
  suggestions: string[];
  relatedCrops: string[];
  priceAlert?: string;
  source: 'gemini' | 'marketplace_db';
}

export interface ChatThreadSummary {
  id: string;
  listingId: string;
  listingNameEn: string;
  listingNameMr: string;
  listingImageUrl: string;
  listingPrice: number;
  priceUnit: string;
  location: string;
  buyerId: string;
  buyerName: string;
  sellerId: string | null;
  sellerName: string;
  status: string;
  updatedAt: string;
  lastMessage: string;
  lastMessageAt: string;
  activeOffer: PriceOfferRecord | null;
}

export interface PriceOfferRecord {
  id: string;
  threadId: string;
  listingId: string;
  proposedByUserId: string;
  proposedByRole: 'buyer' | 'seller';
  pricePerUnit: number;
  quantity: number;
  unit: string;
  totalAmount: number;
  deliveryNote: string;
  status: 'pending' | 'countered' | 'accepted' | 'rejected' | 'superseded';
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageRecord {
  id: string;
  threadId: string;
  senderId: string | null;
  sender: 'buyer' | 'seller' | 'system';
  textEn: string;
  textMr: string;
  createdAt: string;
  time: string;
}

export interface ChatThreadDetailResponse {
  thread: {
    id: string;
    listingId: string;
    buyerId: string;
    sellerId: string | null;
    status: string;
    updatedAt: string;
    myRole: 'buyer' | 'seller' | 'admin';
  };
  listing: {
    id: string;
    nameEn: string;
    nameMr: string;
    price: number;
    priceUnit: string;
    quantity: number;
    unit: string;
    grade: string;
    district: string;
    village: string;
    sellerName: string;
    sellerNameMr: string;
    sellerPhone: string;
    sellerAvatar: string;
    imageUrl: string;
    status: string;
    verified: boolean;
  } | null;
  messages: ChatMessageRecord[];
  offers: PriceOfferRecord[];
  activeOffer: PriceOfferRecord | null;
}

export interface ServerOrderRecord extends OrderRecord {
  buyerId?: string;
  sellerId?: string | null;
  threadId?: string | null;
  routeProgress?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminOverviewResponse {
  kpis: {
    totalFarmers: number;
    totalBuyers: number;
    activeListings: number;
    openReports: number;
    pendingSchemes?: number;
    totalOrders: number;
    orderVolumeInr: number;
    totalCalls: number;
  };
  funnel: Record<string, number>;
}

export interface SchemeCatalogItem {
  id: string;
  nameEn: string;
  nameMr: string;
  subsidyType: string;
  descriptionEn: string;
  descriptionMr: string;
  maxSubsidyPct: number;
  estimatedSubsidy: number;
  farmerContribution: number;
  maxLandAcres: number;
  requiresLandowner: boolean;
  docs: string[];
}

export interface SchemeEligibilityResponse {
  scheme: SchemeCatalogItem;
  eligible: boolean;
  computedSubsidyPct: number;
  estimatedSubsidy: number;
  farmerContribution: number;
  reasonsEn: string[];
  reasonsMr: string[];
  requiredDocs: string[];
}

export interface SchemeDocumentRecord {
  id: string;
  nameEn: string;
  nameMr: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploaded?: boolean;
}

export interface ServerSchemeApplication {
  refNo: string;
  applicantUserId: string;
  schemeId: string;
  schemeNameEn: string;
  schemeNameMr: string;
  schemeType: string;
  applicantName: string;
  aadhaar: string;
  mobile: string;
  districtTaluka: string;
  surveyGutNo: string;
  landArea: number;
  ownership: 'Landowner' | 'Tenant' | 'Labourer';
  irrigation: string[];
  computedSubsidyPct: number;
  subsidyAmount: number;
  status: 'Under Review' | 'Approved' | 'Needs Review' | 'Rejected';
  reviewNote: string;
  submittedAt: string;
  createdAt: string;
  updatedAt: string;
  documents: SchemeDocumentRecord[];
}

export interface AdminSchemeApplicationSummary {
  refNo: string;
  schemeId: string;
  schemeNameEn: string;
  schemeNameMr: string;
  applicantName: string;
  aadhaarMasked: string;
  districtTaluka: string;
  surveyGutNo: string;
  landArea: number;
  ownership: string;
  computedSubsidyPct: number;
  subsidyAmount: number;
  docCount: number;
  status: string;
  reviewNote: string;
  createdAt: string;
}

export interface AdminReportRecord {
  id: string;
  listingId: string;
  listingNameEn: string;
  listingNameMr: string;
  location: string;
  sellerName: string;
  priceLabel: string;
  imageUrl: string;
  listingStatus: string;
  reason: string;
  details: string;
  status: string;
  resolution: string;
  createdAt: string;
}

export interface AdminAuditLogRecord {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  previousState: string | null;
  newState: string | null;
  reason: string;
  createdAt: string;
  actorName: string | null;
  actorRole: string | null;
}

export interface AdminUserRecord {
  id: string;
  maskedPhone: string;
  name: string;
  nameMr: string;
  role: string;
  location: string;
  verified: boolean;
  createdAt: string;
}

export const api = {
  // Auth
  requestOtp: (phone: string, role: AccountRole) =>
    request<OtpRequestResponse>('/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ phone, role }),
    }),

  verifyOtp: (phone: string, otp: string) =>
    request<OtpVerifyResponse>('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ phone, otp }),
    }),

  logout: () =>
    request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),

  getMe: () =>
    request<{ user: UserProfile & { id: string } }>('/auth/me'),

  updateMe: (patch: Partial<UserProfile>) =>
    request<{ user: UserProfile & { id: string } }>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  // Taxonomy
  getTaxonomy: () => request<TaxonomyResponse>('/taxonomy'),

  // Listings
  getListings: (query: ListingsQuery = {}, signal?: AbortSignal) => {
    const params = new URLSearchParams();
    if (query.q) params.set('q', query.q);
    if (query.district) params.set('district', query.district);
    if (query.village) params.set('village', query.village);
    if (query.category && query.category !== 'All') params.set('category', query.category);
    if (query.grade) params.set('grade', query.grade);
    if (query.sort) params.set('sort', query.sort);
    if (query.page) params.set('page', String(query.page));
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    return request<ListingsResponse>(`/listings${qs ? `?${qs}` : ''}`, { signal });
  },

  getMyListings: () => request<MyListingsResponse>('/listings/mine'),

  getSavedListings: () =>
    request<{ ids: string[]; items: ProduceListing[] }>('/listings/saved'),

  getListingById: (id: string) =>
    request<{ item: ProduceListing; unavailable: boolean }>(`/listings/${encodeURIComponent(id)}`),

  createListing: (payload: CreateListingPayload) =>
    request<{ item: ProduceListing; deduplicated: boolean }>('/listings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateListing: (id: string, patch: Partial<ProduceListing>) =>
    request<{ item: ProduceListing }>(`/listings/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  updateListingStatus: (
    id: string,
    status: 'active' | 'sold' | 'inactive' | 'expired' | 'removed',
    reason?: string
  ) =>
    request<{ item: ProduceListing }>(`/listings/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    }),

  deleteListing: (id: string) =>
    request<{ ok: boolean; id: string }>(`/listings/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  recordContact: (id: string, channel: 'call' | 'chat' = 'call') =>
    request<{ ok: boolean; calls: number }>(`/listings/${encodeURIComponent(id)}/contact`, {
      method: 'POST',
      body: JSON.stringify({ channel }),
    }),

  reportListing: (id: string, reason: string, details: string) =>
    request<{ reportId: string; status: string; message: string }>(
      `/listings/${encodeURIComponent(id)}/report`,
      {
        method: 'POST',
        body: JSON.stringify({ reason, details }),
      }
    ),

  saveListing: (id: string) =>
    request<{ ok: boolean; saved: boolean }>(`/listings/${encodeURIComponent(id)}/save`, {
      method: 'POST',
    }),

  unsaveListing: (id: string) =>
    request<{ ok: boolean; saved: boolean }>(`/listings/${encodeURIComponent(id)}/save`, {
      method: 'DELETE',
    }),

  // Uploads
  uploadImage: (dataUrl: string, fileName?: string) =>
    request<{ id: string; filename: string; url: string; mimeType: string; sizeBytes: number }>(
      '/uploads/image',
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl, fileName }),
        timeoutMs: 30_000,
      }
    ),

  // AI (server-side Gemini with real DB-backed fallback)
  getPriceIntelligence: (params: {
    cropName: string;
    district: string;
    unit: string;
    currentPrice?: number;
  }) =>
    request<PriceIntelligenceResponse>('/ai/price-intelligence', {
      method: 'POST',
      body: JSON.stringify(params),
    }),

  getSearchSuggestions: (query: string, district?: string) =>
    request<SearchSuggestionsResponse>('/ai/search-suggestions', {
      method: 'POST',
      body: JSON.stringify({ query, district: district || '' }),
    }),

  // Analytics
  trackEvent: (
    eventName: string,
    payload?: { listingId?: string; properties?: Record<string, string | number | boolean> }
  ) =>
    request<{ ok: boolean }>('/analytics/events', {
      method: 'POST',
      body: JSON.stringify({ eventName, ...payload }),
    }).catch(() => {
      // Non-critical telemetry must never break core user flows
    }),

  // ── Module 2: Chats & Price Negotiation ──────────────────────────
  getChats: () => request<{ threads: ChatThreadSummary[] }>('/chats'),

  openChat: (listingId: string) =>
    request<{ threadId: string; created: boolean }>('/chats', {
      method: 'POST',
      body: JSON.stringify({ listingId }),
    }),

  getChatThread: (threadId: string) =>
    request<ChatThreadDetailResponse>(`/chats/${encodeURIComponent(threadId)}`),

  sendChatMessage: (threadId: string, text: string) =>
    request<{ message: ChatMessageRecord }>(`/chats/${encodeURIComponent(threadId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  submitCounterOffer: (
    threadId: string,
    payload: { pricePerUnit: number; quantity?: number; deliveryNote?: string }
  ) =>
    request<{ offer: PriceOfferRecord }>(`/chats/${encodeURIComponent(threadId)}/offers`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  acceptOffer: (threadId: string, offerId: string, deliveryAddress?: string) =>
    request<{ orderId: string; offerId: string; status: string }>(
      `/chats/${encodeURIComponent(threadId)}/offers/${encodeURIComponent(offerId)}/accept`,
      {
        method: 'POST',
        body: JSON.stringify({ deliveryAddress }),
      }
    ),

  rejectOffer: (threadId: string, offerId: string) =>
    request<{ ok: boolean; status: string }>(
      `/chats/${encodeURIComponent(threadId)}/offers/${encodeURIComponent(offerId)}/reject`,
      { method: 'POST' }
    ),

  // ── Module 2: Orders, Live Tracking & UPI Payments ───────────────
  getOrders: (scope?: 'own' | 'all') =>
    request<{ orders: ServerOrderRecord[] }>(`/orders${scope === 'all' ? '?scope=all' : ''}`),

  getOrderById: (id: string) =>
    request<{
      order: ServerOrderRecord;
      payments: {
        id: string;
        amount: number;
        method: string;
        vpaMasked: string;
        referenceNo: string;
        status: string;
        settlementMode: string;
        createdAt: string;
      }[];
    }>(`/orders/${encodeURIComponent(id)}`),

  createOrder: (payload: {
    listingId: string;
    quantity?: number;
    deliveryAddress?: string;
    idempotencyKey?: string;
  }) =>
    request<{ order: ServerOrderRecord; deduplicated: boolean }>('/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOrderStatus: (id: string, status: 'Confirmed' | 'In Transit' | 'Completed' | 'Cancelled', note?: string) =>
    request<{ order: ServerOrderRecord }>(`/orders/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    }),

  updateOrderTracking: (
    id: string,
    patch: {
      vehicleInfo?: string;
      driverName?: string;
      driverPhone?: string;
      routeProgress?: number;
      etaMinutes?: number;
      distanceKm?: number;
    }
  ) =>
    request<{ order: ServerOrderRecord }>(`/orders/${encodeURIComponent(id)}/tracking`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  payOrder: (
    id: string,
    payload: { method: string; vpa?: string; idempotencyKey?: string }
  ) =>
    request<{
      order: ServerOrderRecord;
      payment: {
        id: string;
        referenceNo: string;
        amount: number;
        method: string;
        settlementMode: string;
        status: string;
      };
      deduplicated: boolean;
    }>(`/orders/${encodeURIComponent(id)}/pay`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // ── Module 2: Admin Moderation & Audit ───────────────────────────
  getAdminOverview: () => request<AdminOverviewResponse>('/admin/overview'),

  getAdminReports: (status: 'open' | 'closed' | 'all' = 'open') =>
    request<{ reports: AdminReportRecord[] }>(`/admin/reports?status=${status}`),

  resolveAdminReport: (
    reportId: string,
    action: 'no_action' | 'hide_listing' | 'restore_listing' | 'remove_listing' | 'approve_listing',
    reason?: string
  ) =>
    request<{ ok: boolean; reportId: string; action: string; listingStatus: string }>(
      `/admin/reports/${encodeURIComponent(reportId)}/resolve`,
      {
        method: 'POST',
        body: JSON.stringify({ action, reason }),
      }
    ),

  getAdminListings: (status = 'all') =>
    request<{ listings: ProduceListing[] }>(`/admin/listings?status=${encodeURIComponent(status)}`),

  moderateListing: (
    listingId: string,
    action: 'hide_listing' | 'restore_listing' | 'remove_listing' | 'approve_listing',
    reason?: string
  ) =>
    request<{ ok: boolean; listingId: string; status: string }>(
      `/admin/listings/${encodeURIComponent(listingId)}/moderate`,
      {
        method: 'POST',
        body: JSON.stringify({ action, reason }),
      }
    ),

  getAdminUsers: () => request<{ users: AdminUserRecord[] }>('/admin/users'),

  getAdminAuditLogs: () => request<{ logs: AdminAuditLogRecord[] }>('/admin/audit-logs'),

  // ── Module 2: Notifications ──────────────────────────────────────
  getNotifications: () =>
    request<{ notifications: NotificationItem[]; unreadCount: number }>('/notifications'),

  markAllNotificationsRead: () =>
    request<{ ok: boolean }>('/notifications/read-all', { method: 'PATCH' }),

  // ── Module 3: Government Schemes & Subsidies ─────────────────────
  getSchemes: () => request<{ schemes: SchemeCatalogItem[] }>('/schemes'),

  checkSchemeEligibility: (payload: {
    schemeId: string;
    ownership: 'Landowner' | 'Tenant' | 'Labourer';
    landArea: number;
    aadhaarLinked: boolean;
    dbtEnabled: boolean;
  }) =>
    request<SchemeEligibilityResponse>('/schemes/check-eligibility', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  uploadSchemeDocument: (payload: {
    docNameEn: string;
    docNameMr?: string;
    fileName: string;
    dataUrl: string;
  }) =>
    request<SchemeDocumentRecord>('/schemes/documents', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 30_000,
    }),

  submitSchemeApplication: (payload: {
    schemeId: string;
    applicantName: string;
    aadhaar: string;
    mobile: string;
    districtTaluka: string;
    surveyGutNo: string;
    landArea: number;
    ownership: 'Landowner' | 'Tenant' | 'Labourer';
    irrigation: string[];
    aadhaarLinked: boolean;
    dbtEnabled: boolean;
    declared: boolean;
    documentIds: string[];
    idempotencyKey?: string;
  }) =>
    request<{ application: ServerSchemeApplication; deduplicated: boolean }>(
      '/schemes/applications',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getMySchemeApplications: () =>
    request<{ applications: ServerSchemeApplication[] }>('/schemes/applications/mine'),

  getSchemeApplication: (refNo: string) =>
    request<{ application: ServerSchemeApplication }>(
      `/schemes/applications/${encodeURIComponent(refNo)}`
    ),

  getAdminSchemes: (status = 'all') =>
    request<{ applications: AdminSchemeApplicationSummary[] }>(
      `/admin/schemes?status=${encodeURIComponent(status)}`
    ),

  reviewAdminScheme: (
    refNo: string,
    status: 'Approved' | 'Needs Review' | 'Rejected',
    note?: string
  ) =>
    request<{ ok: boolean; refNo: string; status: string; reviewNote: string }>(
      `/admin/schemes/${encodeURIComponent(refNo)}/review`,
      {
        method: 'POST',
        body: JSON.stringify({ status, note }),
      }
    ),
};
