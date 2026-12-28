export type ScreenId =
  | 'catalog'
  | 'search'
  | 'publish'
  | 'seller'
  | 'chat'
  | 'saved'
  | 'profile'
  | 'order-details'
  | 'live-tracking'
  | 'upi-payment'
  | 'scheme-checker'
  | 'scheme-apply'
  | 'scheme-success'
  | 'admin'
  | 'login';

export type AccountRole = 'buyer' | 'farmer' | 'moderator' | 'admin';

export type ProduceCategory =
  | 'All'
  | 'Vegetables'
  | 'Fruits'
  | 'Grains'
  | 'Spices & Cash Crops'
  | 'Organic';

export interface ProduceListing {
  id: string;
  ownerId?: string | null;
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
  grade: string;
  postedAgo: string;
  publishedDate: string;
  publishedAt?: string;
  expiresAt?: string;
  createdAt?: string;
  updatedAt?: string;
  verified: boolean;
  isOrganic?: boolean;
  sellerName: string;
  sellerNameMr: string;
  sellerPhone: string;
  sellerAvatar?: string;
  imageUrl: string;
  description?: string;
  status: 'active' | 'sold' | 'expired' | 'inactive' | 'pending' | 'removed';
  views: number;
  calls: number;
  ownedByFarmer?: boolean;
  isSaved?: boolean;
}

export interface ChatMessage {
  id: string;
  sender: 'buyer' | 'seller' | 'system';
  textEn: string;
  textMr?: string;
  time: string;
}

export interface ActiveOffer {
  listingId: string;
  pricePerKg: number;
  quantityQuintals: number;
  totalAmount: number;
  status: 'pending' | 'accepted' | 'countered';
  deliveryNote: string;
}

export interface OrderRecord {
  id: string;
  date: string;
  status: 'Completed' | 'Confirmed' | 'In Transit' | 'Pending';
  statusMr: string;
  listingId: string;
  productNameEn: string;
  productNameMr: string;
  grade: string;
  quantity: number;
  unit: string;
  ratePerUnit: number;
  subtotal: number;
  transportFee: number;
  total: number;
  paymentMethod: string;
  paid: boolean;
  producerName: string;
  producerLocation: string;
  producerPhone: string;
  imageUrl: string;
  deliveryAddress: string;
  vehicleInfo: string;
  driverName: string;
  driverPhone: string;
  etaMinutes?: number;
  distanceKm?: number;
  timeline: {
    step: string;
    stepMr: string;
    time: string;
    completed: boolean;
    active?: boolean;
  }[];
}

export interface SchemeOption {
  id: string;
  nameEn: string;
  nameMr: string;
  subsidyType: string;
  maxSubsidyPct: number;
  estimatedSubsidy: number;
  farmerContribution: number;
  docs: string[];
}

export interface SchemeApplication {
  refNo: string;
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
  subsidyAmount: number;
  submittedAt: string;
  status: 'Under Review' | 'Approved' | 'Needs Review';
  documents: {
    nameEn: string;
    nameMr: string;
    uploaded: boolean;
    fileName?: string;
  }[];
}

export interface AdminQueueItem {
  id: string;
  kind: 'listing' | 'scheme';
  titleEn: string;
  titleMr: string;
  reference: string;
  subtitle: string;
  highlight: string;
  imageUrl?: string;
  status: 'pending' | 'approved' | 'rejected';
}

export interface ActivityLogEntry {
  id: string;
  icon: 'check_circle' | 'person_add' | 'payments' | 'cancel' | 'verified';
  tone: 'primary' | 'secondary' | 'tertiary' | 'error';
  title: string;
  description: string;
  time: string;
}

export interface UserProfile {
  id?: string;
  name: string;
  nameMr: string;
  phone: string;
  location: string;
  village?: string;
  district?: string;
  role: AccountRole;
  avatarUrl: string;
  verified: boolean;
  language: 'bilingual' | 'en' | 'mr';
  notificationsEnabled: boolean;
  deliveryAddress: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  targetScreen?: ScreenId;
  entityId?: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  type?: 'success' | 'info' | 'error';
}
