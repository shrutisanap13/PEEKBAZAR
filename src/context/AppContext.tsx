import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AccountRole,
  NotificationItem,
  OrderRecord,
  ProduceCategory,
  ProduceListing,
  ScreenId,
  ToastMessage,
  UserProfile,
} from '../types';
import {
  IMAGES,
  DISTRICTS as DEFAULT_DISTRICTS,
  VILLAGES as DEFAULT_VILLAGES,
} from '../data/seed';
import {
  api,
  getAuthToken,
  setAuthToken,
  type CreateListingPayload,
  type CropTaxonomy,
  type OtpRequestResponse,
} from '../services/api';

const GUEST_USER: UserProfile = {
  name: 'Guest Visitor',
  nameMr: 'पाहुणे',
  phone: '',
  location: 'Maharashtra',
  role: 'buyer',
  avatarUrl: IMAGES.buyerRahul,
  verified: false,
  language: 'bilingual',
  notificationsEnabled: true,
  deliveryAddress: '',
};

interface AppContextValue {
  screen: ScreenId;
  screenHistory: ScreenId[];
  navigate: (next: ScreenId, options?: { resetHistory?: boolean }) => void;
  goBack: () => void;

  // User & auth (backed by real SQLite sessions)
  user: UserProfile;
  isAuthenticated: boolean;
  authLoading: boolean;
  updateUser: (patch: Partial<UserProfile>) => void;
  requestOtp: (phone: string, role: AccountRole) => Promise<OtpRequestResponse>;
  verifyOtp: (phone: string, otp: string) => Promise<UserProfile>;
  logout: () => Promise<void>;

  // Taxonomy from DB
  cropTaxonomy: CropTaxonomy[];
  districts: string[];
  villages: string[];
  villagesByDistrict: Record<string, string[]>;

  // Catalog & search (Module 1)
  listings: ProduceListing[];
  activeTotal: number;
  isLoadingListings: boolean;
  listingsError: string | null;
  refreshListings: () => Promise<void>;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  selectedDistrict: string;
  setSelectedDistrict: (d: string) => void;
  selectedVillage: string;
  setSelectedVillage: (v: string) => void;
  selectedCategory: ProduceCategory;
  setSelectedCategory: (c: ProduceCategory) => void;
  selectedGradeFilter: string | null;
  setSelectedGradeFilter: (g: string | null) => void;
  openSearchWith: (query?: string, district?: string, grade?: string | null) => void;

  // Listing actions (Module 1)
  addListing: (listing: CreateListingPayload) => Promise<ProduceListing>;
  updateListing: (id: string, patch: Partial<ProduceListing>) => Promise<void>;
  updateListingStatus: (
    id: string,
    status: 'active' | 'sold' | 'inactive' | 'expired' | 'removed',
    reason?: string
  ) => Promise<void>;
  deleteListing: (id: string) => Promise<void>;
  recordCall: (listingId: string) => void;

  // Saved watchlist (Modules 1 & 2)
  savedIds: string[];
  toggleSaved: (listingId: string) => void;

  // Chat & negotiation (Module 2)
  activeChatThreadId: string | null;
  setActiveChatThreadId: (id: string | null) => void;
  openChatFor: (listingId: string) => void;

  // Orders & payment (Module 2)
  orders: OrderRecord[];
  activeOrderId: string;
  setActiveOrderId: (id: string) => void;
  refreshOrders: () => Promise<void>;
  openOrder: (orderId: string, screen?: 'order-details' | 'live-tracking' | 'upi-payment') => void;
  createOrderFromListing: (listingId: string, qty?: number) => void;

  // Government schemes (Module 3)
  selectedSchemeId: string;
  setSelectedSchemeId: (id: string) => void;
  schemeDraft: {
    landArea: number;
    ownership: 'Landowner' | 'Tenant' | 'Labourer';
    irrigation: string[];
    aadhaarLinked: boolean;
    dbtEnabled: boolean;
  };
  setSchemeDraft: (patch: Partial<AppContextValue['schemeDraft']>) => void;
  activeSchemeRef: string;
  setActiveSchemeRef: (ref: string) => void;

  // Admin real badge count (Modules 2 & 3)
  adminPendingCount: number;
  refreshAdminBadge: () => Promise<void>;

  // Notifications & toasts (all modules)
  notifications: NotificationItem[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  markAllNotificationsRead: () => void;
  markNotificationRead: (id: string) => void;
  notificationsOpen: boolean;
  setNotificationsOpen: (open: boolean) => void;
  toasts: ToastMessage[];
  showToast: (text: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [screen, setScreen] = useState<ScreenId>('catalog');
  const [screenHistory, setScreenHistory] = useState<ScreenId[]>([]);

  const [user, setUser] = useState<UserProfile>(GUEST_USER);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);

  const [listings, setListings] = useState<ProduceListing[]>([]);
  const [activeTotal, setActiveTotal] = useState(0);
  const [isLoadingListings, setIsLoadingListings] = useState(true);
  const [listingsError, setListingsError] = useState<string | null>(null);

  const [cropTaxonomy, setCropTaxonomy] = useState<CropTaxonomy[]>([]);
  const [districts, setDistricts] = useState<string[]>(DEFAULT_DISTRICTS);
  const [villages, setVillages] = useState<string[]>(DEFAULT_VILLAGES);
  const [villagesByDistrict, setVillagesByDistrict] = useState<Record<string, string[]>>({});
  const [savedIds, setSavedIds] = useState<string[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState(DEFAULT_DISTRICTS[0]);
  const [selectedVillage, setSelectedVillage] = useState(DEFAULT_VILLAGES[0]);
  const [selectedCategory, setSelectedCategory] = useState<ProduceCategory>('All');
  const [selectedGradeFilter, setSelectedGradeFilter] = useState<string | null>(null);

  const [activeChatThreadId, setActiveChatThreadId] = useState<string | null>(null);
  const [activeOrderId, setActiveOrderId] = useState('');
  const [orders, setOrders] = useState<OrderRecord[]>([]);

  const [selectedSchemeId, setSelectedSchemeId] = useState('pm-kusum');
  const [schemeDraft, setSchemeDraftState] = useState({
    landArea: 2.5,
    ownership: 'Landowner' as 'Landowner' | 'Tenant' | 'Labourer',
    irrigation: ['Borewell'],
    aadhaarLinked: true,
    dbtEnabled: true,
  });
  const [activeSchemeRef, setActiveSchemeRef] = useState('');

  const [adminPendingCount, setAdminPendingCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((text: string, type: ToastMessage['type'] = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshListings = useCallback(async () => {
    setIsLoadingListings(true);
    setListingsError(null);
    try {
      const res = await api.getListings({ limit: 50, sort: 'newest' });
      setListings(res.items);
      setActiveTotal(res.activeTotal);
    } catch (err) {
      setListingsError(err instanceof Error ? err.message : 'Unable to load listings');
    } finally {
      setIsLoadingListings(false);
    }
  }, []);

  const refreshOrders = useCallback(async () => {
    if (!isAuthenticated) {
      setOrders([]);
      return;
    }
    try {
      const res = await api.getOrders();
      setOrders(res.orders);
      if (res.orders.length > 0 && !activeOrderId) {
        setActiveOrderId(res.orders[0].id);
      }
    } catch {
      // Screens handle explicit error states
    }
  }, [isAuthenticated, activeOrderId]);

  const refreshNotifications = useCallback(async () => {
    if (!isAuthenticated) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const res = await api.getNotifications();
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore transient notification errors
    }
  }, [isAuthenticated]);

  const refreshAdminBadge = useCallback(async () => {
    if (!isAuthenticated || (user.role !== 'admin' && user.role !== 'moderator')) {
      setAdminPendingCount(0);
      return;
    }
    try {
      const ov = await api.getAdminOverview();
      setAdminPendingCount((ov.kpis.openReports || 0) + (ov.kpis.pendingSchemes || 0));
    } catch {
      // ignore transient badge refresh errors
    }
  }, [isAuthenticated, user.role]);

  useEffect(() => {
    if (isAuthenticated) {
      void refreshOrders();
      void refreshNotifications();
      void refreshAdminBadge();
    } else {
      setOrders([]);
      setNotifications([]);
      setUnreadCount(0);
      setSavedIds([]);
      setAdminPendingCount(0);
      setActiveChatThreadId(null);
      setActiveOrderId('');
      setActiveSchemeRef('');
    }
  }, [isAuthenticated, refreshOrders, refreshNotifications, refreshAdminBadge]);

  useEffect(() => {
    let cancelled = false;
    const bootstrap = async () => {
      api
        .getTaxonomy()
        .then((tax) => {
          if (cancelled) return;
          setCropTaxonomy(tax.crops);
          setDistricts([DEFAULT_DISTRICTS[0], ...tax.districts]);
          setVillages([DEFAULT_VILLAGES[0], ...tax.villages]);
          setVillagesByDistrict(tax.villagesByDistrict);
        })
        .catch(() => {});

      if (getAuthToken()) {
        try {
          const me = await api.getMe();
          if (!cancelled) {
            setIsAuthenticated(true);
            setUser({
              ...GUEST_USER,
              ...me.user,
              avatarUrl:
                me.user.avatarUrl ||
                (me.user.role === 'farmer'
                  ? IMAGES.farmerKisanrao
                  : me.user.role === 'admin'
                  ? IMAGES.adminPortrait
                  : IMAGES.buyerRahul),
            });
            const saved = await api.getSavedListings();
            if (!cancelled) setSavedIds(saved.ids);
          }
        } catch {
          setAuthToken(null);
          if (!cancelled) {
            setIsAuthenticated(false);
            setUser(GUEST_USER);
          }
        }
      }
      if (!cancelled) setAuthLoading(false);
      if (!cancelled) await refreshListings();
      if (!cancelled) {
        void api.trackEvent('home_viewed', {
          properties: { deviceClass: window.innerWidth < 768 ? 'mobile' : 'desktop' },
        });
      }
    };
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [refreshListings]);

  const navigate = useCallback(
    (next: ScreenId, options?: { resetHistory?: boolean }) => {
      if (next === screen) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (options?.resetHistory) {
        setScreenHistory([]);
      } else {
        setScreenHistory((prev) => [...prev.slice(-12), screen]);
      }
      setScreen(next);
      setNotificationsOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [screen]
  );

  const goBack = useCallback(() => {
    setNotificationsOpen(false);
    if (screenHistory.length > 0) {
      const prev = screenHistory[screenHistory.length - 1];
      setScreenHistory((h) => h.slice(0, -1));
      setScreen(prev);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setScreen('catalog');
    }
  }, [screenHistory]);

  const updateUser = useCallback(
    (patch: Partial<UserProfile>) => {
      setUser((prev) => ({ ...prev, ...patch }));
      if (isAuthenticated) {
        api
          .updateMe(patch)
          .then((res) => setUser((prev) => ({ ...prev, ...res.user })))
          .catch((err) => {
            showToast(err instanceof Error ? err.message : 'Failed to sync profile', 'error');
          });
      }
    },
    [isAuthenticated, showToast]
  );

  const requestOtp = useCallback(async (phone: string, role: AccountRole) => {
    return api.requestOtp(phone, role);
  }, []);

  const verifyOtp = useCallback(
    async (phone: string, otp: string) => {
      const res = await api.verifyOtp(phone, otp);
      setAuthToken(res.token);
      setIsAuthenticated(true);
      const nextUser: UserProfile = {
        ...GUEST_USER,
        ...res.user,
        avatarUrl:
          res.user.avatarUrl ||
          (res.user.role === 'farmer'
            ? IMAGES.farmerKisanrao
            : res.user.role === 'admin'
            ? IMAGES.adminPortrait
            : IMAGES.buyerRahul),
      };
      setUser(nextUser);

      api
        .getSavedListings()
        .then((saved) => setSavedIds(saved.ids))
        .catch(() => {});

      void refreshListings();
      showToast(`Welcome, ${nextUser.name}!`, 'success');
      navigate(
        nextUser.role === 'farmer'
          ? 'seller'
          : nextUser.role === 'admin' || nextUser.role === 'moderator'
          ? 'admin'
          : 'catalog',
        { resetHistory: true }
      );
      return nextUser;
    },
    [navigate, refreshListings, showToast]
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Clear local state regardless of network status
    }
    setAuthToken(null);
    setIsAuthenticated(false);
    setUser(GUEST_USER);
    showToast('Logged out successfully / तुम्ही यशस्वीरित्या बाहेर पडलात', 'info');
    navigate('login', { resetHistory: true });
  }, [navigate, showToast]);

  const openSearchWith = useCallback(
    (query?: string, district?: string, grade?: string | null) => {
      if (query !== undefined) setSearchQuery(query);
      if (district !== undefined) setSelectedDistrict(district);
      if (grade !== undefined) setSelectedGradeFilter(grade);
      navigate('search');
    },
    [navigate]
  );

  const addListing = useCallback(
    async (data: CreateListingPayload): Promise<ProduceListing> => {
      const res = await api.createListing(data);
      const created = res.item;
      setListings((prev) => (prev.some((l) => l.id === created.id) ? prev : [created, ...prev]));
      if (!res.deduplicated) setActiveTotal((n) => n + 1);
      showToast(
        res.deduplicated
          ? 'Listing already submitted / तुमची जाहिरात आधीच नोंदवली गेली आहे'
          : 'Listing published successfully! / शेतमाल यशस्वीरित्या प्रकाशित झाला!'
      );
      return created;
    },
    [showToast]
  );

  const updateListing = useCallback(async (id: string, patch: Partial<ProduceListing>) => {
    const res = await api.updateListing(id, patch);
    setListings((prev) => prev.map((item) => (item.id === id ? res.item : item)));
  }, []);

  const updateListingStatus = useCallback(
    async (
      id: string,
      status: 'active' | 'sold' | 'inactive' | 'expired' | 'removed',
      reason?: string
    ) => {
      const res = await api.updateListingStatus(id, status, reason);
      setListings((prev) => {
        if (status === 'removed') return prev.filter((item) => item.id !== id);
        return prev.map((item) => (item.id === id ? res.item : item));
      });
      void refreshListings();
    },
    [refreshListings]
  );

  const deleteListing = useCallback(
    async (id: string) => {
      await api.deleteListing(id);
      setListings((prev) => prev.filter((item) => item.id !== id));
      void refreshListings();
    },
    [refreshListings]
  );

  const recordCall = useCallback(
    (listingId: string) => {
      const target = listings.find((l) => l.id === listingId);
      setListings((prev) =>
        prev.map((item) => (item.id === listingId ? { ...item, calls: item.calls + 1 } : item))
      );
      void api.recordContact(listingId, 'call').catch(() => {});
      if (target) showToast(`Dialing ${target.sellerName} (${target.sellerPhone})`, 'info');
    },
    [listings, showToast]
  );

  const toggleSaved = useCallback(
    (listingId: string) => {
      if (!isAuthenticated) {
        showToast('Please sign in with OTP to save listings to your watchlist.', 'info');
        navigate('login');
        return;
      }
      const exists = savedIds.includes(listingId);
      setSavedIds((prev) =>
        exists ? prev.filter((id) => id !== listingId) : [listingId, ...prev]
      );
      const op = exists ? api.unsaveListing(listingId) : api.saveListing(listingId);
      op.catch(() => {
        setSavedIds((prev) =>
          exists ? [listingId, ...prev] : prev.filter((id) => id !== listingId)
        );
        showToast('Could not update watchlist. Please try again.', 'error');
      });
      showToast(
        exists ? 'Removed from watchlist / यादीतून काढले' : 'Saved to watchlist / यादीत जतन केले',
        'info'
      );
    },
    [isAuthenticated, navigate, savedIds, showToast]
  );

  const openChatFor = useCallback(
    (listingId: string) => {
      if (!isAuthenticated) {
        showToast('Please sign in with OTP to negotiate directly with the seller.', 'info');
        navigate('login');
        return;
      }
      api
        .openChat(listingId)
        .then((res) => {
          setActiveChatThreadId(res.threadId);
          navigate('chat');
        })
        .catch((err) => {
          showToast(err instanceof Error ? err.message : 'Unable to open chat thread', 'error');
        });
    },
    [isAuthenticated, navigate, showToast]
  );

  const openOrder = useCallback(
    (
      orderId: string,
      target: 'order-details' | 'live-tracking' | 'upi-payment' = 'order-details'
    ) => {
      setActiveOrderId(orderId);
      navigate(target);
    },
    [navigate]
  );

  const createOrderFromListing = useCallback(
    (listingId: string, qty?: number) => {
      if (!isAuthenticated) {
        showToast('Please sign in with OTP to place an order.', 'info');
        navigate('login');
        return;
      }
      api
        .createOrder({
          listingId,
          quantity: qty,
          idempotencyKey: `ord-${listingId}-${Date.now()}`,
        })
        .then((res) => {
          setOrders((prev) =>
            prev.some((o) => o.id === res.order.id) ? prev : [res.order, ...prev]
          );
          setActiveOrderId(res.order.id);
          showToast(`Created order #${res.order.id}`);
          navigate('upi-payment');
          void refreshNotifications();
        })
        .catch((err) => {
          showToast(err instanceof Error ? err.message : 'Unable to create order', 'error');
        });
    },
    [isAuthenticated, navigate, refreshNotifications, showToast]
  );

  const setSchemeDraft = useCallback((patch: Partial<AppContextValue['schemeDraft']>) => {
    setSchemeDraftState((prev) => ({ ...prev, ...patch }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    if (!isAuthenticated) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    void api.markAllNotificationsRead().catch(() => {});
  }, [isAuthenticated]);

  const markNotificationRead = useCallback(
    (id: string) => {
      if (!isAuthenticated) return;
      setNotifications((prev) => {
        const target = prev.find((n) => n.id === id);
        if (target && !target.read) {
          setUnreadCount((c) => Math.max(0, c - 1));
        }
        return prev.map((n) => (n.id === id ? { ...n, read: true } : n));
      });
      void fetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PATCH',
        credentials: 'include',
        headers: getAuthToken() ? { Authorization: `Bearer ${getAuthToken()}` } : undefined,
      }).catch(() => {});
    },
    [isAuthenticated]
  );

  return (
    <AppContext.Provider
      value={{
        screen,
        screenHistory,
        navigate,
        goBack,
        user,
        isAuthenticated,
        authLoading,
        updateUser,
        requestOtp,
        verifyOtp,
        logout,
        cropTaxonomy,
        districts,
        villages,
        villagesByDistrict,
        listings,
        activeTotal,
        isLoadingListings,
        listingsError,
        refreshListings,
        searchQuery,
        setSearchQuery,
        selectedDistrict,
        setSelectedDistrict,
        selectedVillage,
        setSelectedVillage,
        selectedCategory,
        setSelectedCategory,
        selectedGradeFilter,
        setSelectedGradeFilter,
        openSearchWith,
        addListing,
        updateListing,
        updateListingStatus,
        deleteListing,
        recordCall,
        savedIds,
        toggleSaved,
        activeChatThreadId,
        setActiveChatThreadId,
        openChatFor,
        orders,
        activeOrderId,
        setActiveOrderId,
        refreshOrders,
        openOrder,
        createOrderFromListing,
        selectedSchemeId,
        setSelectedSchemeId,
        schemeDraft,
        setSchemeDraft,
        activeSchemeRef,
        setActiveSchemeRef,
        adminPendingCount,
        refreshAdminBadge,
        notifications,
        unreadCount,
        refreshNotifications,
        markAllNotificationsRead,
        markNotificationRead,
        notificationsOpen,
        setNotificationsOpen,
        toasts,
        showToast,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
