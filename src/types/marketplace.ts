export type AppSectionId = 'store' | 'sell';

export type WatchConditionId = 'new' | 'pre-owned';

export type WatchConditionGradeId =
  | 'new'
  | 'excellent'
  | 'very-good'
  | 'good'
  | 'fair'
  | 'poor';

export type WatchBrandId =
  | 'Rolex'
  | 'Patek Philippe'
  | 'Audemars Piguet'
  | 'Omega'
  | 'Cartier'
  | 'Vacheron Constantin';

export interface WatchListing {
  id: string;
  brand: string;
  titleAr: string;
  reference: string;
  year: number;
  condition: WatchConditionId;
  conditionGrade?: WatchConditionGradeId;
  conditionGradeAr: string;
  priceUsd: number;
  imageUrl?: string;
  imageUrls?: string[];
  hasBox: boolean;
  hasPapers: boolean;
  caseMaterialAr: string;
  sizeMm: number;
  movementAr: string;
  warrantyAr?: string;
  descriptionAr: string;
  sellerNameAr?: string;
  sellerPhone?: string;
  sellerBankName?: string;
  sellerBankHolder?: string;
  sellerIbanMasked?: string;
  isUserListing?: boolean;
  featured?: boolean;
}

export interface CartItem {
  id: string;
  listingId?: string;
  titleAr: string;
  subtitleAr: string;
  priceUsd: number;
  quantity: number;
  imageUrl?: string;
  sellerNameAr?: string;
  sellerBankName?: string;
  sellerIbanMasked?: string;
  kind: 'store-watch';
}

export type PaymentGatewayId = 'card' | 'apple-pay' | 'tabby' | 'bank-wire' | 'cod';
export type CardBrandId = 'Visa' | 'Mastercard' | 'Mada' | 'Amex' | 'Card';
export type OrderStatusId =
  | 'paid-sandbox'
  | 'pending-wire'
  | 'pending-cod'
  | 'authenticated'
  | 'shipped'
  | 'completed'
  | 'cancelled';

export interface PaymentBreakdown {
  subtotalUsd: number;
  shippingUsd: number;
  gatewayFeeUsd: number;
  totalUsd: number;
  installmentUsd: number;
  installmentsCount: number;
}

export interface OrderLineItem {
  titleAr: string;
  quantity: number;
  unitPriceUsd: number;
  commissionUsd?: number;
  sellerNetUsd?: number;
  sellerNameAr?: string;
  sellerBankName?: string;
  sellerIbanMasked?: string;
  kind: CartItem['kind'];
}

export interface CommissionBreakdown {
  grossPriceUsd: number;
  commissionRatePct: number;
  platformFeeUsd: number;
  sellerPayoutUsd: number;
}

export interface WatchOrderBankSplit {
  watchSubtotalUsd: number;
  commissionRatePct: number;
  platformCommissionUsd: number;
  sellerWatchPayoutUsd: number;
  shippingAndFeesUsd: number;
  buyerTotalPayableUsd: number;
  itemsBreakdown: {
    titleAr: string;
    quantity: number;
    unitPriceUsd: number;
    lineSubtotalUsd: number;
    commissionUsd: number;
    sellerNetUsd: number;
    sellerNameAr: string;
    sellerBankLabel: string;
  }[];
  sellerAccountsSummary: string;
}

export interface PlatformLedgerTotals {
  totalOrders: number;
  grossSalesUsd: number;
  totalCommissionUsd: number;
  totalSellerPayoutUsd: number;
}

export interface MarketplaceOrder {
  orderNumber: string;
  paymentReference: string;
  createdAt: string;
  customerName: string;
  email: string;
  phone: string;
  city: string;
  paymentMethod: PaymentGatewayId;
  paymentLabelAr: string;
  paymentMode: 'sandbox' | 'live';
  cardBrand?: CardBrandId;
  cardLast4?: string;
  wireReference?: string;
  buyerBankName?: string;
  buyerIbanMasked?: string;
  sellerBankSummary?: string;
  commissionAccountMasked?: string;
  status: OrderStatusId;
  statusLabelAr: string;
  subtotalUsd: number;
  shippingUsd: number;
  gatewayFeeUsd: number;
  commissionRatePct: number;
  platformFeeUsd: number;
  sellerPayoutUsd: number;
  totalUsd: number;
  itemsCount: number;
  lineItems: OrderLineItem[];
}

export interface AiAppraisalResult {
  minUsd: number;
  fairUsd: number;
  maxUsd: number;
  demandLevelAr: string;
  suggestedTitleAr: string;
  analysisAr: string;
  checklistAr: string[];
}

export type IdentityDocType = 'saudi-national' | 'saudi-iqama' | 'gcc-id' | 'passport';

export interface PledgeRecord {
  pledgeNumber: string;
  signedAt: string;
  fullName: string;
  idType: IdentityDocType;
  idTypeLabelAr: string;
  maskedId: string;
  maskedPhone?: string;
  commissionRatePct: number;
  pledgeTextAr: string;
  mode: 'local-sandbox';
}

export interface UserAccount {
  id: string;
  provider: 'google-local';
  fullName: string;
  email: string;
  phone?: string;
  city?: string;
  bankName?: string;
  bankAccountHolder?: string;
  iban?: string;
  maskedIban?: string;
  idType: IdentityDocType;
  idNumber: string;
  maskedId: string;
  pledgeAccepted: boolean;
  pledgeNumber?: string;
  pledgeSignedAt?: string;
  pledgeCommissionRatePct?: number;
  createdAt: string;
}

export interface DirectMessage {
  id: string;
  senderRole: 'buyer' | 'seller';
  senderName: string;
  senderPhone?: string;
  body: string;
  createdAt: string;
}

export interface MessageThread {
  id: string;
  listingId: string;
  listingTitleAr: string;
  listingBrand: string;
  listingReference: string;
  listingImageUrl?: string;
  sellerNameAr: string;
  sellerPhone: string;
  buyerName: string;
  buyerPhone?: string;
  updatedAt: string;
  messages: DirectMessage[];
}

