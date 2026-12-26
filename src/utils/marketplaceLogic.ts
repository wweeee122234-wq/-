import {
  CardBrandId,
  CartItem,
  CommissionBreakdown,
  DirectMessage,
  IdentityDocType,
  MarketplaceOrder,
  MessageThread,
  OrderStatusId,
  PaymentBreakdown,
  PaymentGatewayId,
  PlatformLedgerTotals,
  UserAccount,
  WatchConditionGradeId,
  WatchConditionId,
  WatchListing,
  WatchOrderBankSplit,
} from '../types/marketplace';

export type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'year-desc';

export function formatUsdPrice(amount: number): string {
  return `${Math.round(amount).toLocaleString('en-US')} $`;
}

export interface ListingFilterOptions {
  condition: 'all' | WatchConditionId;
  conditionGrade?: 'all' | WatchConditionGradeId;
  brand: string;
  query: string;
  sort: SortOption;
  wishlistOnly?: boolean;
  wishlistIds?: string[];
}

export function filterAndSortListings(
  listings: WatchListing[],
  filters: ListingFilterOptions
): WatchListing[] {
  const q = filters.query.trim().toLowerCase();
  const wishlistSet = filters.wishlistIds ? new Set(filters.wishlistIds) : null;

  const filtered = listings.filter((item) => {
    if (filters.wishlistOnly && wishlistSet && !wishlistSet.has(item.id)) {
      return false;
    }
    if (filters.condition !== 'all' && item.condition !== filters.condition) {
      return false;
    }
    if (filters.conditionGrade && filters.conditionGrade !== 'all') {
      const resolvedGrade = item.conditionGrade ?? (item.condition === 'new' ? 'new' : 'excellent');
      if (resolvedGrade !== filters.conditionGrade) {
        return false;
      }
    }
    if (filters.brand !== 'الكل' && item.brand !== filters.brand) {
      return false;
    }
    if (q) {
      const hay = `${item.titleAr} ${item.brand} ${item.reference} ${item.caseMaterialAr}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  if (filters.sort === 'price-asc') {
    sorted.sort((a, b) => a.priceUsd - b.priceUsd);
  } else if (filters.sort === 'price-desc') {
    sorted.sort((a, b) => b.priceUsd - a.priceUsd);
  } else if (filters.sort === 'year-desc') {
    sorted.sort((a, b) => b.year - a.year);
  } else {
    sorted.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
  }
  return sorted;
}

export function calculateCartTotal(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.priceUsd * item.quantity, 0);
}

export function countCartItems(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

export function addItemToCart(items: CartItem[], incoming: Omit<CartItem, 'quantity'>): CartItem[] {
  const existingIdx = items.findIndex((i) => i.id === incoming.id);
  if (existingIdx >= 0) {
    return items.map((item, idx) =>
      idx === existingIdx ? { ...item, quantity: Math.min(9, item.quantity + 1) } : item
    );
  }
  return [{ ...incoming, quantity: 1 }, ...items];
}

export function updateCartQuantity(items: CartItem[], id: string, delta: number): CartItem[] {
  return items
    .map((item) => (item.id === id ? { ...item, quantity: item.quantity + delta } : item))
    .filter((item) => item.quantity > 0);
}

export function generateOrderNumber(): string {
  const num = 1000 + Math.floor(Math.random() * 8999);
  return `DT-${num}`;
}

export function generatePaymentReference(): string {
  const num = 100000 + Math.floor(Math.random() * 899999);
  return `PAY-${num}`;
}

export const DEFAULT_PLATFORM_COMMISSION_PCT = 2.5;
export const MIN_PLATFORM_COMMISSION_PCT = 0;
export const MAX_PLATFORM_COMMISSION_PCT = 25;
export const FREE_INSURED_SHIPPING_THRESHOLD_USD = 10000;
export const INSURED_SHIPPING_FEE_USD = 95;
export const COD_HANDLING_FEE_USD = 45;

export function clampCommissionRate(ratePct: number): number {
  if (!Number.isFinite(ratePct)) return DEFAULT_PLATFORM_COMMISSION_PCT;
  const clamped = Math.min(MAX_PLATFORM_COMMISSION_PCT, Math.max(MIN_PLATFORM_COMMISSION_PCT, ratePct));
  return Math.round(clamped * 100) / 100;
}

export function calculateSellerCommission(
  grossPriceUsd: number,
  commissionRatePct: number
): CommissionBreakdown {
  const safeGross = Math.max(0, Math.round(Number(grossPriceUsd) || 0));
  const rate = clampCommissionRate(commissionRatePct);
  const platformFeeUsd = Math.round((safeGross * rate) / 100);
  const sellerPayoutUsd = Math.max(0, safeGross - platformFeeUsd);

  return {
    grossPriceUsd: safeGross,
    commissionRatePct: rate,
    platformFeeUsd,
    sellerPayoutUsd,
  };
}

export function calculatePlatformLedgerTotals(orders: MarketplaceOrder[]): PlatformLedgerTotals {
  return orders.reduce<PlatformLedgerTotals>(
    (acc, order) => {
      const fee =
        typeof order.platformFeeUsd === 'number'
          ? order.platformFeeUsd
          : calculateSellerCommission(order.subtotalUsd ?? order.totalUsd, DEFAULT_PLATFORM_COMMISSION_PCT).platformFeeUsd;
      const gross = Math.max(0, Number(order.subtotalUsd ?? order.totalUsd) || 0);
      const payout =
        typeof order.sellerPayoutUsd === 'number'
          ? order.sellerPayoutUsd
          : Math.max(0, gross - fee);

      return {
        totalOrders: acc.totalOrders + 1,
        grossSalesUsd: acc.grossSalesUsd + gross,
        totalCommissionUsd: acc.totalCommissionUsd + fee,
        totalSellerPayoutUsd: acc.totalSellerPayoutUsd + payout,
      };
    },
    {
      totalOrders: 0,
      grossSalesUsd: 0,
      totalCommissionUsd: 0,
      totalSellerPayoutUsd: 0,
    }
  );
}

export function buildCommissionLedgerCsv(orders: MarketplaceOrder[]): string {
  const escapeCsv = (val: string | number): string => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
    return str;
  };
  const header = [
    'OrderNumber',
    'Date',
    'GrossSaleUSD',
    'CommissionRatePct',
    'PlatformCommissionUSD',
    'SellerPayoutUSD',
    'PaymentMethod',
    'Status',
  ].join(',');
  const rows = orders.map((o) =>
    [
      o.orderNumber,
      o.createdAt,
      o.subtotalUsd ?? o.totalUsd,
      o.commissionRatePct ?? DEFAULT_PLATFORM_COMMISSION_PCT,
      o.platformFeeUsd ?? 0,
      o.sellerPayoutUsd ?? 0,
      o.paymentMethod,
      o.status,
    ]
      .map(escapeCsv)
      .join(',')
  );
  return [header, ...rows].join('\n');
}

export interface PaymentGatewayMeta {
  id: PaymentGatewayId;
  labelAr: string;
  subtitleAr: string;
  badgeText: string;
  feeUsd: number;
}

export const PAYMENT_GATEWAYS: PaymentGatewayMeta[] = [
  {
    id: 'card',
    labelAr: 'بطاقة ائتمان / مدى',
    subtitleAr: 'Visa · Mastercard · Mada · Amex',
    badgeText: 'فوري',
    feeUsd: 0,
  },
  {
    id: 'apple-pay',
    labelAr: 'Apple Pay',
    subtitleAr: 'دفع سريع ومشفّر بلمسة واحدة',
    badgeText: 'Express',
    feeUsd: 0,
  },
  {
    id: 'tabby',
    labelAr: 'تابي / تمارا',
    subtitleAr: 'قسّم مبلغك على 4 دفعات شهرية بدون فوائد',
    badgeText: '0% فوائد',
    feeUsd: 0,
  },
  {
    id: 'bank-wire',
    labelAr: 'تحويل بنكي مباشر',
    subtitleAr: 'تحويل بنكي مباشر إلى حساب DAR AL-TAJ',
    badgeText: 'Bank Wire',
    feeUsd: 0,
  },
  {
    id: 'cod',
    labelAr: 'الدفع عند الاستلام',
    subtitleAr: 'ادفع نقداً أو بالبطاقة عند استلام الساعة مباشرة',
    badgeText: '+45 $',
    feeUsd: COD_HANDLING_FEE_USD,
  },
];

export interface BankWireDisplayInfo {
  beneficiary: string;
  bankName: string;
  maskedIban: string;
  swift: string;
  purposeAr?: string;
}

export const BANK_WIRE_INFO: BankWireDisplayInfo = {
  beneficiary: 'DAR AL-TAJ Horology',
  bankName: 'Saudi National Bank (SNB) — البنك الأهلي السعودي',
  maskedIban: 'SA94 •••• •••• •••• •••• 6208',
  swift: 'NCBKSAJE',
  purposeAr: 'حساب المنصة لتحصيل عمولة المنصة فقط — منفصل عن حسابات البائعين والمشترين',
};

export function normalizeBankIban(iban: string): string {
  return iban.replace(/\s+/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 34);
}

export function isValidBankIban(iban: string): boolean {
  const clean = normalizeBankIban(iban);
  return clean.length >= 15 && clean.length <= 34 && /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(clean);
}

export function maskBankIban(iban: string): string {
  const clean = iban.replace(/\s+/g, '').toUpperCase();
  if (clean.length < 8) return '••••••••••••••••';
  return `${clean.slice(0, 4)} •••• •••• •••• •••• ${clean.slice(-4)}`;
}

export function formatGroupedIban(iban: string): string {
  const clean = iban.replace(/\s+/g, '').toUpperCase();
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

export function formatSellerBankLabel(
  sellerName?: string,
  bankName?: string,
  maskedIban?: string
): string {
  const cleanBank = bankName?.trim();
  const cleanIban = maskedIban?.trim();
  if (cleanBank && cleanIban) return `${cleanBank} (${cleanIban})`;
  if (cleanBank) return cleanBank;
  if (cleanIban) return `IBAN: ${cleanIban}`;
  return sellerName?.trim()
    ? `حساب البائع المباشر (${sellerName.trim()})`
    : 'حساب البائع المباشر';
}

export function calculateWatchOrderBankSplit(
  items: CartItem[],
  shippingUsd: number,
  gatewayFeeUsd: number,
  commissionRatePct: number
): WatchOrderBankSplit {
  const rate = clampCommissionRate(commissionRatePct);
  let watchSubtotalUsd = 0;
  let platformCommissionUsd = 0;
  let sellerWatchPayoutUsd = 0;

  const sellerSummaries = new Set<string>();

  const itemsBreakdown = items.map((item) => {
    const qty = Math.max(1, Math.floor(item.quantity || 1));
    const unit = Math.max(0, Math.round(Number(item.priceUsd) || 0));
    const lineSubtotalUsd = unit * qty;
    const comm = calculateSellerCommission(lineSubtotalUsd, rate);
    const sellerNameAr = item.sellerNameAr?.trim() || 'DAR AL-TAJ Horology';
    const sellerBankLabel = formatSellerBankLabel(
      sellerNameAr,
      item.sellerBankName,
      item.sellerIbanMasked
    );

    watchSubtotalUsd += lineSubtotalUsd;
    platformCommissionUsd += comm.platformFeeUsd;
    sellerWatchPayoutUsd += comm.sellerPayoutUsd;
    sellerSummaries.add(`${sellerNameAr}: ${sellerBankLabel}`);

    return {
      titleAr: item.titleAr,
      quantity: qty,
      unitPriceUsd: unit,
      lineSubtotalUsd,
      commissionUsd: comm.platformFeeUsd,
      sellerNetUsd: comm.sellerPayoutUsd,
      sellerNameAr,
      sellerBankLabel,
    };
  });

  const safeShipping = Math.max(0, Math.round(Number(shippingUsd) || 0));
  const safeGatewayFee = Math.max(0, Math.round(Number(gatewayFeeUsd) || 0));
  const shippingAndFeesUsd = safeShipping + safeGatewayFee;

  return {
    watchSubtotalUsd,
    commissionRatePct: rate,
    platformCommissionUsd,
    sellerWatchPayoutUsd,
    shippingAndFeesUsd,
    buyerTotalPayableUsd: watchSubtotalUsd + shippingAndFeesUsd,
    itemsBreakdown,
    sellerAccountsSummary: Array.from(sellerSummaries).join(' · ') || 'حساب البائع المباشر',
  };
}

export function getAvailablePaymentGateways(
  enabledIds?: readonly string[]
): PaymentGatewayMeta[] {
  if (!enabledIds || enabledIds.length === 0) {
    return PAYMENT_GATEWAYS.filter((gw) => gw.id === 'bank-wire');
  }
  const allowed = new Set(enabledIds);
  const filtered = PAYMENT_GATEWAYS.filter((gw) => allowed.has(gw.id));
  return filtered.length > 0
    ? filtered
    : PAYMENT_GATEWAYS.filter((gw) => gw.id === 'bank-wire');
}

export function calculatePaymentBreakdown(
  subtotalUsd: number,
  gateway: PaymentGatewayId
): PaymentBreakdown {
  const safeSubtotal = Math.max(0, Math.round(subtotalUsd));
  const shippingUsd =
    safeSubtotal === 0 || safeSubtotal >= FREE_INSURED_SHIPPING_THRESHOLD_USD
      ? 0
      : INSURED_SHIPPING_FEE_USD;
  const gatewayFeeUsd = gateway === 'cod' && safeSubtotal > 0 ? COD_HANDLING_FEE_USD : 0;
  const totalUsd = safeSubtotal + shippingUsd + gatewayFeeUsd;
  const installmentsCount = 4;
  const installmentUsd = Math.ceil(totalUsd / installmentsCount);

  return {
    subtotalUsd: safeSubtotal,
    shippingUsd,
    gatewayFeeUsd,
    totalUsd,
    installmentUsd,
    installmentsCount,
  };
}

export function getPaymentLabelAr(gateway: PaymentGatewayId): string {
  return PAYMENT_GATEWAYS.find((g) => g.id === gateway)?.labelAr ?? 'بطاقة ائتمان / مدى';
}

export function getOrderStatusLabelAr(status: OrderStatusId): string {
  switch (status) {
    case 'paid-sandbox':
      return 'تم التفويض والدفع (تجريبي)';
    case 'pending-wire':
      return 'بانتظار تأكيد التحويل البنكي';
    case 'pending-cod':
      return 'مجدول للدفع عند الاستلام';
    case 'authenticated':
      return 'تم تجهيز الطلب';
    case 'shipped':
      return 'تم الشحن';
    default:
      return 'قيد المراجعة';
  }
}

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

export function detectCardBrand(cardNumber: string): CardBrandId {
  const digits = digitsOnly(cardNumber);
  if (/^(440795|440647|421141|458456|588845|636120|96820)/.test(digits)) return 'Mada';
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Card';
}

export function formatCardNumber(raw: string): string {
  const digits = digitsOnly(raw).slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function extractCardLast4(raw: string): string {
  const digits = digitsOnly(raw);
  return digits.slice(-4);
}

export function isValidLuhn(cardNumber: string): boolean {
  const digits = digitsOnly(cardNumber);
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let doubleDigit = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (doubleDigit) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    doubleDigit = !doubleDigit;
  }
  return sum % 10 === 0;
}

export function isValidExpiry(expiry: string): boolean {
  const cleaned = expiry.trim();
  const match = cleaned.match(/^(\d{2})\/(\d{2})$/);
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return false;
  const now = new Date();
  const expEnd = new Date(year, month, 0, 23, 59, 59);
  return expEnd.getTime() >= now.getTime();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function formatExpiryInput(raw: string): string {
  const d = digitsOnly(raw).slice(0, 4);
  if (d.length <= 2) return d;
  return `${d.slice(0, 2)}/${d.slice(2)}`;
}

export const CART_STORAGE_KEY = 'dar_altaj_cart_v1';
export const USER_LISTINGS_STORAGE_KEY = 'dar_altaj_user_listings_v1';
export const ORDERS_STORAGE_KEY = 'dar_altaj_orders_v2';
export const WISHLIST_STORAGE_KEY = 'dar_altaj_wishlist_v1';
export const COMMISSION_RATE_STORAGE_KEY = 'dar_altaj_commission_rate_v1';
export const USER_ACCOUNT_STORAGE_KEY = 'dar_altaj_account_v1';
export const MESSAGES_STORAGE_KEY = 'dar_altaj_messages_v1';
export const DAR_ALTAJ_SUPPORT_PHONE = '+966 50 123 4567';

export const IDENTITY_DOC_OPTIONS: {
  id: IdentityDocType;
  labelAr: string;
  placeholder: string;
  hintAr: string;
}[] = [
  {
    id: 'saudi-national',
    labelAr: 'هوية وطنية (سعودية)',
    placeholder: '10XXXXXXXX',
    hintAr: '10 أرقام تبدأ بالرقم 1',
  },
  {
    id: 'saudi-iqama',
    labelAr: 'رقم إقامة',
    placeholder: '20XXXXXXXX',
    hintAr: '10 أرقام تبدأ بالرقم 2',
  },
  {
    id: 'gcc-id',
    labelAr: 'هوية خليجية',
    placeholder: '784-1990-1234567-1',
    hintAr: 'من 8 إلى 18 رقماً',
  },
  {
    id: 'passport',
    labelAr: 'جواز سفر',
    placeholder: 'A12345678',
    hintAr: 'من 6 إلى 16 حرفاً أو رقماً',
  },
];

export function getIdentityDocLabelAr(idType: IdentityDocType): string {
  return IDENTITY_DOC_OPTIONS.find((opt) => opt.id === idType)?.labelAr ?? 'هوية وطنية';
}

export function sanitizeIdentityInput(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
}

export function normalizeIdentityChars(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function validateIdentityNumber(idType: IdentityDocType, raw: string): boolean {
  const normalized = normalizeIdentityChars(raw);
  if (idType === 'saudi-national') {
    return /^1\d{9}$/.test(normalized);
  }
  if (idType === 'saudi-iqama') {
    return /^2\d{9}$/.test(normalized);
  }
  if (idType === 'gcc-id') {
    return /^\d{8,18}$/.test(normalized);
  }
  return /^[A-Z0-9]{6,16}$/.test(normalized);
}

export function maskIdNumber(raw: string): string {
  const normalized = normalizeIdentityChars(raw);
  if (normalized.length <= 4) {
    return '••••';
  }
  const head = normalized.slice(0, 2);
  const tail = normalized.slice(-3);
  const hiddenCount = Math.max(3, normalized.length - 5);
  return `${head}${'•'.repeat(hiddenCount)}${tail}`;
}

export function buildCommissionPledgeText(params: {
  fullName: string;
  maskedId: string;
  commissionRatePct: number;
}): string {
  const name = params.fullName.trim() || 'صاحب الحساب';
  const masked = params.maskedId.trim() || '••••••••';
  const rate = clampCommissionRate(params.commissionRatePct);
  return (
    `أتعهد أنا ${name}، صاحب الهوية رقم (\u2066${masked}\u2069)، أمام الله ثم أمام إدارة منصة DAR AL-TAJ ` +
    `بدفع عمولة المنصة البالغة (${rate}%) من قيمة كل عملية بيع تتم عن طريق المنصة أو بسببي خلالها، ` +
    `وأقرّ بأن هذه العمولة أمانة في ذمتي واجبة السداد خلال 3 أيام عمل من إتمام البيع، ` +
    `وأن جميع بيانات الساعة المعروضة وصورها وحالتها صحيحة وأصلية بالكامل.`
  );
}

export function normalizePhoneDigits(raw: string): string {
  const arabicToWestern = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  return arabicToWestern.replace(/\D/g, '');
}

export function isValidMobileNumber(raw: string): boolean {
  const digits = normalizePhoneDigits(raw);
  return digits.length >= 9 && digits.length <= 15;
}

export function maskPhoneNumber(raw: string): string {
  const digits = normalizePhoneDigits(raw);
  if (digits.length < 7) return '••••';
  const head = digits.slice(0, 3);
  const tail = digits.slice(-3);
  const hiddenCount = Math.max(3, digits.length - 6);
  return `${head}${'•'.repeat(hiddenCount)}${tail}`;
}

export function formatPhoneForWhatsApp(raw: string): string {
  let digits = normalizePhoneDigits(raw);
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (/^05\d{8}$/.test(digits)) {
    return `966${digits.slice(1)}`;
  }
  if (/^5\d{8}$/.test(digits)) {
    return `966${digits}`;
  }
  return digits;
}

export function buildTelHref(raw: string): string {
  const cleaned = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[^\d+]/g, '');
  return `tel:${cleaned}`;
}

export function buildWhatsAppInquiryUrl(
  phone: string,
  listingTitleAr: string,
  reference: string
): string {
  const waDigits = formatPhoneForWhatsApp(phone);
  const message = `مرحباً، أنا مهتم بشراء الساعة «${listingTitleAr}» (Ref. ${reference}) المعروضة على DAR AL-TAJ.`;
  return `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`;
}

export function getListingContactPhone(listing: WatchListing): string {
  return listing.sellerPhone && isValidMobileNumber(listing.sellerPhone)
    ? listing.sellerPhone
    : DAR_ALTAJ_SUPPORT_PHONE;
}

export function getListingSellerLabel(listing: WatchListing): string {
  return listing.sellerNameAr?.trim() || 'DAR AL-TAJ Horology';
}

export function getThreadIdForListing(listingId: string): string {
  return `thr_${listingId}`;
}

export function appendMessageToThreads(
  threads: MessageThread[],
  meta: {
    listingId: string;
    listingTitleAr: string;
    listingBrand: string;
    listingReference: string;
    listingImageUrl?: string;
    sellerNameAr: string;
    sellerPhone: string;
    buyerName: string;
    buyerPhone?: string;
  },
  message: DirectMessage
): MessageThread[] {
  const threadId = getThreadIdForListing(meta.listingId);
  const existingIdx = threads.findIndex((t) => t.id === threadId);
  if (existingIdx >= 0) {
    const current = threads[existingIdx];
    const hasDuplicate = current.messages.some((m) => m.id === message.id);
    if (hasDuplicate) {
      return threads;
    }
    const updated: MessageThread = {
      ...current,
      listingBrand: current.listingBrand || meta.listingBrand,
      listingReference: current.listingReference || meta.listingReference,
      listingImageUrl: current.listingImageUrl || meta.listingImageUrl,
      buyerName: meta.buyerName || current.buyerName,
      buyerPhone: meta.buyerPhone || current.buyerPhone,
      updatedAt: message.createdAt,
      messages: [...current.messages, message].slice(-100),
    };
    const rest = threads.filter((_, i) => i !== existingIdx);
    return [updated, ...rest];
  }
  const newThread: MessageThread = {
    id: threadId,
    listingId: meta.listingId,
    listingTitleAr: meta.listingTitleAr,
    listingBrand: meta.listingBrand,
    listingReference: meta.listingReference,
    listingImageUrl: meta.listingImageUrl,
    sellerNameAr: meta.sellerNameAr,
    sellerPhone: meta.sellerPhone,
    buyerName: meta.buyerName,
    buyerPhone: meta.buyerPhone,
    updatedAt: message.createdAt,
    messages: [message],
  };
  return [newThread, ...threads];
}

export function upsertIncomingServerThread(
  threads: MessageThread[],
  incoming: MessageThread
): MessageThread[] {
  const existingIdx = threads.findIndex((t) => t.id === incoming.id);
  if (existingIdx < 0) {
    return [incoming, ...threads];
  }
  const existing = threads[existingIdx];
  const byMsgId = new Map<string, DirectMessage>();
  for (const m of existing.messages) byMsgId.set(m.id, m);
  for (const m of incoming.messages) byMsgId.set(m.id, m);

  const merged: MessageThread = {
    ...existing,
    ...incoming,
    listingBrand: incoming.listingBrand || existing.listingBrand,
    listingReference: incoming.listingReference || existing.listingReference,
    listingImageUrl: incoming.listingImageUrl || existing.listingImageUrl,
    buyerName: incoming.buyerName || existing.buyerName,
    buyerPhone: incoming.buyerPhone || existing.buyerPhone,
    messages: Array.from(byMsgId.values()).slice(-100),
  };
  const rest = threads.filter((_, i) => i !== existingIdx);
  return [merged, ...rest];
}

export function mergeServerThreads(
  localThreads: MessageThread[],
  serverThreads: MessageThread[]
): MessageThread[] {
  const byId = new Map<string, MessageThread>();
  for (const thr of serverThreads) {
    byId.set(thr.id, thr);
  }
  for (const local of localThreads) {
    const existing = byId.get(local.id);
    if (!existing) {
      byId.set(local.id, local);
      continue;
    }
    const byMsgId = new Map<string, DirectMessage>();
    for (const m of local.messages) byMsgId.set(m.id, m);
    for (const m of existing.messages) byMsgId.set(m.id, m);
    byId.set(local.id, {
      ...local,
      ...existing,
      listingBrand: existing.listingBrand || local.listingBrand,
      listingReference: existing.listingReference || local.listingReference,
      listingImageUrl: existing.listingImageUrl || local.listingImageUrl,
      messages: Array.from(byMsgId.values()).slice(-100),
    });
  }
  return Array.from(byId.values());
}

export function buildChatDraftFromListing(
  listing: WatchListing,
  account?: UserAccount | null
): MessageThread {
  return {
    id: getThreadIdForListing(listing.id),
    listingId: listing.id,
    listingTitleAr: listing.titleAr,
    listingBrand: listing.brand,
    listingReference: listing.reference,
    listingImageUrl: getListingImages(listing)[0] ?? listing.imageUrl,
    sellerNameAr: getListingSellerLabel(listing),
    sellerPhone: getListingContactPhone(listing),
    buyerName: account?.fullName?.trim() || '',
    buyerPhone: account?.phone?.trim() || '',
    updatedAt: '',
    messages: [],
  };
}

export function isAccountVerifiedForSelling(account: UserAccount | null): boolean {
  if (!account) return false;
  return Boolean(
    account.fullName.trim().length >= 3 &&
      isValidEmail(account.email) &&
      isValidMobileNumber(account.phone ?? '') &&
      validateIdentityNumber(account.idType, account.idNumber) &&
      account.pledgeAccepted
  );
}

export function safeLoadObject<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

export function safeSaveObject<T>(key: string, value: T | null): void {
  try {
    if (value === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function safeLoadArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function safeSaveArray<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export const MAX_LISTING_IMAGES = 10;
export const MAX_SINGLE_IMAGE_BYTES = 5_000_000;

export interface ConditionGradeMeta {
  id: WatchConditionGradeId;
  condition: WatchConditionId;
  labelAr: string;
  shortAr: string;
  hintAr: string;
  badgeClass: string;
}

export const WATCH_CONDITION_GRADES: ConditionGradeMeta[] = [
  {
    id: 'new',
    condition: 'new',
    labelAr: 'جديد',
    shortAr: 'جديد غير ملبوس',
    hintAr: 'لم تُلبس مطلقاً بكامل حالتها الأصلية',
    badgeClass: 'border-[#c9a96e]/40 bg-[#c9a96e]/12 text-[#eed8ab]',
  },
  {
    id: 'excellent',
    condition: 'pre-owned',
    labelAr: 'ممتازة',
    shortAr: 'بحالة ممتازة',
    hintAr: 'شبه جديدة مع آثار استخدام دقيقة جداً بالكاد تُرى',
    badgeClass: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
  },
  {
    id: 'very-good',
    condition: 'pre-owned',
    labelAr: 'جيد جداً',
    shortAr: 'بحالة جيد جداً',
    hintAr: 'خدوش سطحية خفيفة لا تؤثر على المظهر العام أو الأداء',
    badgeClass: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
  },
  {
    id: 'good',
    condition: 'pre-owned',
    labelAr: 'جيد',
    shortAr: 'بحالة جيد',
    hintAr: 'علامات استخدام واضحة مع عمل الحركة بشكل سليم',
    badgeClass: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  },
  {
    id: 'fair',
    condition: 'pre-owned',
    labelAr: 'مقبول',
    shortAr: 'بحالة مقبول',
    hintAr: 'خدوش أو آثار استخدام ملحوظة قد تحتاج تلميعاً أو صيانة',
    badgeClass: 'border-orange-500/35 bg-orange-500/10 text-orange-300',
  },
  {
    id: 'poor',
    condition: 'pre-owned',
    labelAr: 'سيئة',
    shortAr: 'بحالة سيئة',
    hintAr: 'تحتاج إلى ترميم أو إصلاح وتُعرض كما هي حسب الصور',
    badgeClass: 'border-rose-500/35 bg-rose-500/10 text-rose-300',
  },
];

export function getConditionGradeMeta(
  gradeId?: WatchConditionGradeId,
  condition?: WatchConditionId
): ConditionGradeMeta {
  const fallbackId: WatchConditionGradeId = condition === 'new' ? 'new' : 'excellent';
  const targetId = gradeId ?? fallbackId;
  return (
    WATCH_CONDITION_GRADES.find((g) => g.id === targetId) ??
    WATCH_CONDITION_GRADES[1]
  );
}

export function getListingImages(listing: WatchListing): string[] {
  const collected: string[] = [];
  if (Array.isArray(listing.imageUrls)) {
    for (const url of listing.imageUrls) {
      if (typeof url === 'string' && url.trim() && !collected.includes(url)) {
        collected.push(url);
      }
    }
  }
  if (typeof listing.imageUrl === 'string' && listing.imageUrl.trim() && !collected.includes(listing.imageUrl)) {
    collected.unshift(listing.imageUrl);
  }
  return collected;
}

export function promoteImageToCover(images: string[], index: number): string[] {
  if (index <= 0 || index >= images.length) return images;
  const next = [...images];
  const [chosen] = next.splice(index, 1);
  next.unshift(chosen);
  return next;
}

export function removeImageAtIndex(images: string[], index: number): string[] {
  if (index < 0 || index >= images.length) return images;
  return images.filter((_, i) => i !== index);
}

export function canAddMoreImages(currentCount: number, max = MAX_LISTING_IMAGES): number {
  return Math.max(0, max - Math.max(0, currentCount));
}

export function compressImageFileToDataUrl(
  file: File,
  maxDimension = 1000,
  quality = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('ملف الصورة فارغ.'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        try {
          const width = img.naturalWidth || img.width;
          const height = img.naturalHeight || img.height;
          if (!width || !height) {
            resolve(dataUrl);
            return;
          }
          const scale = Math.min(1, maxDimension / Math.max(width, height));
          const targetW = Math.max(1, Math.round(width * scale));
          const targetH = Math.max(1, Math.round(height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}


