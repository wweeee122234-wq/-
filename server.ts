import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'http';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Keep API keys strictly on server
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const APPRAISAL_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    minUsd: { type: 'integer' },
    fairUsd: { type: 'integer' },
    maxUsd: { type: 'integer' },
    demandLevelAr: { type: 'string' },
    suggestedTitleAr: { type: 'string' },
    analysisAr: { type: 'string' },
    checklistAr: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: [
    'minUsd',
    'fairUsd',
    'maxUsd',
    'demandLevelAr',
    'suggestedTitleAr',
    'analysisAr',
    'checklistAr',
  ],
};

const VALID_GATEWAYS = new Set(['card', 'apple-pay', 'tabby', 'bank-wire', 'cod']);
const VALID_CARD_BRANDS = new Set(['Visa', 'Mastercard', 'Mada', 'Amex', 'Card']);
const VALID_ID_TYPES = new Set(['saudi-national', 'saudi-iqama', 'gcc-id', 'passport']);
const FREE_INSURED_SHIPPING_THRESHOLD_USD = 10000;
const INSURED_SHIPPING_FEE_USD = 95;
const COD_HANDLING_FEE_USD = 45;
const MIN_COMMISSION_PCT = 0;
const MAX_COMMISSION_PCT = 25;
let platformCommissionRatePct = 2.5;

function clampCommissionPct(rate: number): number {
  if (!Number.isFinite(rate)) return platformCommissionRatePct;
  return Math.round(Math.min(MAX_COMMISSION_PCT, Math.max(MIN_COMMISSION_PCT, rate)) * 100) / 100;
}

interface StoredOrder {
  orderNumber: string;
  paymentReference: string;
  createdAt: string;
  customerName: string;
  email: string;
  phone: string;
  city: string;
  paymentMethod: 'card' | 'apple-pay' | 'tabby' | 'bank-wire' | 'cod';
  paymentLabelAr: string;
  paymentMode: 'sandbox' | 'live';
  cardBrand?: string;
  cardLast4?: string;
  wireReference?: string;
  buyerBankName?: string;
  buyerIbanMasked?: string;
  sellerBankSummary?: string;
  commissionAccountMasked?: string;
  status:
    | 'paid-sandbox'
    | 'pending-wire'
    | 'pending-cod'
    | 'authenticated'
    | 'shipped'
    | 'completed'
    | 'cancelled';
  statusLabelAr: string;
  subtotalUsd: number;
  shippingUsd: number;
  gatewayFeeUsd: number;
  commissionRatePct: number;
  platformFeeUsd: number;
  sellerPayoutUsd: number;
  totalUsd: number;
  itemsCount: number;
  lineItems: {
    titleAr: string;
    quantity: number;
    unitPriceUsd: number;
    commissionUsd?: number;
    sellerNetUsd?: number;
    sellerNameAr?: string;
    sellerBankName?: string;
    sellerIbanMasked?: string;
    kind: string;
  }[];
}

const ORDER_STATUS_LABELS: Record<StoredOrder['status'], string> = {
  'paid-sandbox': 'تم التفويض والدفع (تجريبي)',
  'pending-wire': 'بانتظار تأكيد التحويل البنكي',
  'pending-cod': 'مجدول للدفع عند الاستلام',
  authenticated: 'قيد التجهيز والمراجعة',
  shipped: 'تم الشحن والتسليم للمندوب',
  completed: 'مكتمل وتم التسليم',
  cancelled: 'ملغي',
};

interface StoredListing {
  id: string;
  brand: string;
  titleAr: string;
  reference: string;
  year: number;
  condition: string;
  conditionGradeAr: string;
  priceUsd: number;
  estimatedCommissionUsd: number;
  sellerNameAr: string;
  sellerPhone: string;
  sellerBankName?: string;
  sellerIbanMasked?: string;
  hasBox: boolean;
  hasPapers: boolean;
  photosCount: number;
  createdAt: string;
}

interface StoredMessageEntry {
  id: string;
  senderRole: 'buyer' | 'seller';
  senderName: string;
  senderPhone?: string;
  body: string;
  createdAt: string;
}

interface StoredThread {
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
  messages: StoredMessageEntry[];
}

interface AdminSession {
  token: string;
  expiresAt: number;
}

const ADMIN_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_ADMIN_SESSIONS = 32;
const adminSessions = new Map<string, AdminSession>();

const failedLoginAttempts = new Map<string, { count: number; lockUntil: number }>();
const MAX_LOGIN_FAILURES = 5;
const LOGIN_LOCK_MS = 60_000;

let claimedAdminSalt: string | null = null;
let claimedAdminHash: string | null = null;

const recentListings = new Map<string, StoredListing>();
const MAX_LISTINGS = 120;
const recentThreads = new Map<string, StoredThread>();
const MAX_THREADS = 150;

function getEnvAdminPasscode(): string {
  return process.env.ADMIN_PASSCODE?.trim() ?? '';
}

function hashPasswordScrypt(password: string, saltHex: string): Buffer {
  return crypto.scryptSync(password, saltHex, 64);
}

function safeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyAdminPassword(candidate: string): boolean {
  if (!candidate) return false;
  const envPass = getEnvAdminPasscode();
  if (envPass) {
    return safeCompareStrings(candidate, envPass);
  }
  if (!claimedAdminSalt || !claimedAdminHash) {
    return false;
  }
  const derived = hashPasswordScrypt(candidate, claimedAdminSalt);
  const stored = Buffer.from(claimedAdminHash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function issueAdminSession(): AdminSession {
  const now = Date.now();
  for (const [k, s] of adminSessions.entries()) {
    if (s.expiresAt <= now) adminSessions.delete(k);
  }
  if (adminSessions.size >= MAX_ADMIN_SESSIONS) {
    const oldest = adminSessions.keys().next().value;
    if (oldest) adminSessions.delete(oldest);
  }
  const token = crypto.randomBytes(32).toString('hex');
  const session: AdminSession = { token, expiresAt: now + ADMIN_SESSION_TTL_MS };
  adminSessions.set(token, session);
  return session;
}

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length >= 32 ? token : null;
}

function requireAdmin(req: Request, res: Response): boolean {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'يلزم تسجيل الدخول للوصول إلى هذه الصفحة.' });
    return false;
  }
  const session = adminSessions.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    if (session) adminSessions.delete(token);
    res.status(401).json({ error: 'انتهت صلاحية الجلسة. يرجى إعادة تسجيل الدخول.' });
    return false;
  }
  return true;
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function saveListingInMemory(listing: StoredListing): void {
  if (recentListings.size >= MAX_LISTINGS && !recentListings.has(listing.id)) {
    const oldest = recentListings.keys().next().value;
    if (oldest) recentListings.delete(oldest);
  }
  recentListings.set(listing.id, listing);
}

function saveThreadInMemory(thread: StoredThread): void {
  if (recentThreads.has(thread.id)) {
    recentThreads.delete(thread.id);
  } else if (recentThreads.size >= MAX_THREADS) {
    const oldest = recentThreads.keys().next().value;
    if (oldest) recentThreads.delete(oldest);
  }
  recentThreads.set(thread.id, thread);
}

interface ChatParticipantPresence {
  clientId: string;
  role: 'buyer' | 'seller';
  name: string;
}

interface ChatClientState {
  clientId: string;
  threadId?: string;
  role?: 'buyer' | 'seller';
  name?: string;
  isAlive: boolean;
}

const chatClients = new Map<WebSocket, ChatClientState>();

function listThreadsNewestFirst(): StoredThread[] {
  return Array.from(recentThreads.values()).reverse();
}

function sendWsJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastChatAll(payload: Record<string, unknown>, exclude?: WebSocket): void {
  const serialized = JSON.stringify(payload);
  for (const ws of chatClients.keys()) {
    if (ws !== exclude && ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function broadcastChatRoom(
  threadId: string,
  payload: Record<string, unknown>,
  exclude?: WebSocket
): void {
  const serialized = JSON.stringify(payload);
  for (const [ws, state] of chatClients.entries()) {
    if (ws !== exclude && state.threadId === threadId && ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function broadcastRoomPresence(threadId: string): void {
  const participants: ChatParticipantPresence[] = [];
  for (const state of chatClients.values()) {
    if (state.threadId === threadId) {
      participants.push({
        clientId: state.clientId,
        role: state.role === 'seller' ? 'seller' : 'buyer',
        name: state.name || (state.role === 'seller' ? 'البائع' : 'مشتري'),
      });
    }
  }
  broadcastChatRoom(threadId, {
    type: 'chat:presence',
    threadId,
    onlineCount: participants.length,
    participants,
  });
}

function upsertThreadMessage(raw: Record<string, unknown>):
  | { ok: true; thread: StoredThread; message: StoredMessageEntry; duplicate: boolean }
  | { ok: false; error: string } {
  const threadId = clampString(raw?.threadId, 80);
  const listingId = clampString(raw?.listingId, 64);
  const listingTitleAr = clampString(raw?.listingTitleAr, 120);
  const listingBrand = clampString(raw?.listingBrand, 60) || 'DAR AL-TAJ';
  const listingReference = clampString(raw?.listingReference, 40) || 'CUSTOM';
  const rawImage = typeof raw?.listingImageUrl === 'string' ? raw.listingImageUrl.trim() : '';
  const listingImageUrl =
    rawImage && !rawImage.startsWith('data:') && rawImage.length <= 512 ? rawImage : undefined;
  const sellerNameAr = clampString(raw?.sellerNameAr, 80);
  const sellerPhone = clampString(raw?.sellerPhone, 32);
  const buyerName = clampString(raw?.buyerName, 80);
  const buyerPhone = clampString(raw?.buyerPhone, 32) || undefined;
  const senderRole = raw?.senderRole === 'seller' ? 'seller' : 'buyer';
  const senderName = clampString(raw?.senderName, 80);
  const senderPhone = clampString(raw?.senderPhone, 32) || undefined;
  const body = clampString(raw?.body, 1000);
  const messageId =
    clampString(raw?.messageId ?? raw?.id, 80) ||
    `msg_${Date.now()}_${crypto.randomInt(100, 999)}`;
  const createdAt =
    clampString(raw?.createdAt, 60) ||
    new Date().toLocaleString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
      day: 'numeric',
      month: 'short',
    });

  if (!threadId || !listingId || !listingTitleAr || !senderName || !body) {
    return { ok: false, error: 'بيانات الرسالة غير مكتملة.' };
  }

  const existing = recentThreads.get(threadId);
  if (existing) {
    const existingMsg = existing.messages.find((m) => m.id === messageId);
    if (existingMsg) {
      return { ok: true, thread: existing, message: existingMsg, duplicate: true };
    }
  }

  const entry: StoredMessageEntry = {
    id: messageId,
    senderRole,
    senderName,
    senderPhone,
    body,
    createdAt,
  };

  const thread: StoredThread = existing
    ? {
        ...existing,
        listingBrand: existing.listingBrand || listingBrand,
        listingReference: existing.listingReference || listingReference,
        listingImageUrl: existing.listingImageUrl || listingImageUrl,
        buyerName: buyerName || existing.buyerName,
        buyerPhone: buyerPhone || existing.buyerPhone,
        updatedAt: createdAt,
        messages: [...existing.messages, entry].slice(-100),
      }
    : {
        id: threadId,
        listingId,
        listingTitleAr,
        listingBrand,
        listingReference,
        listingImageUrl,
        sellerNameAr: sellerNameAr || 'DAR AL-TAJ Horology',
        sellerPhone: sellerPhone || '+966 50 123 4567',
        buyerName: buyerName || senderName,
        buyerPhone,
        updatedAt: createdAt,
        messages: [entry],
      };

  saveThreadInMemory(thread);
  return { ok: true, thread, message: entry, duplicate: false };
}

// Bounded in-memory order store for server-side verification & lookup
const recentOrders = new Map<string, StoredOrder>();
const MAX_ORDERS = 200;

interface StoredPledge {
  pledgeNumber: string;
  signedAt: string;
  fullName: string;
  email: string;
  idType: 'saudi-national' | 'saudi-iqama' | 'gcc-id' | 'passport';
  idTypeLabelAr: string;
  maskedId: string;
  maskedPhone: string;
  commissionRatePct: number;
  pledgeTextAr: string;
  mode: 'local-sandbox';
}

const recentPledges = new Map<string, StoredPledge>();
const MAX_PLEDGES = 200;

function getIdTypeLabelAr(idType: string): string {
  switch (idType) {
    case 'saudi-national':
      return 'هوية وطنية (سعودية)';
    case 'saudi-iqama':
      return 'رقم إقامة';
    case 'gcc-id':
      return 'هوية خليجية';
    case 'passport':
      return 'جواز سفر';
    default:
      return 'هوية وطنية';
  }
}

function savePledgeInMemory(pledge: StoredPledge): void {
  if (recentPledges.size >= MAX_PLEDGES) {
    const oldestKey = recentPledges.keys().next().value;
    if (oldestKey) recentPledges.delete(oldestKey);
  }
  recentPledges.set(pledge.pledgeNumber, pledge);
}

function saveOrderInMemory(order: StoredOrder): void {
  if (recentOrders.size >= MAX_ORDERS) {
    const oldestKey = recentOrders.keys().next().value;
    if (oldestKey) recentOrders.delete(oldestKey);
  }
  recentOrders.set(order.orderNumber, order);
}

function clampString(v: unknown, maxLen: number): string {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

function computeServerTotals(
  rawItems: unknown,
  gateway: string,
  ratePct: number
): {
  lineItems: StoredOrder['lineItems'];
  subtotalUsd: number;
  shippingUsd: number;
  gatewayFeeUsd: number;
  platformFeeUsd: number;
  sellerPayoutUsd: number;
  sellerBankSummary: string;
  totalUsd: number;
  itemsCount: number;
} | null {
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 25) {
    return null;
  }

  const lineItems: StoredOrder['lineItems'] = [];
  const sellerSummaries = new Set<string>();
  let subtotalUsd = 0;
  let platformFeeUsd = 0;
  let sellerPayoutUsd = 0;
  let itemsCount = 0;

  for (const item of rawItems) {
    const titleAr = clampString(item?.titleAr, 120);
    const quantity = Math.floor(Number(item?.quantity));
    const unitPriceUsd = Math.round(Number(item?.unitPriceUsd));
    const sellerNameAr = clampString(item?.sellerNameAr, 80) || 'DAR AL-TAJ Horology';
    const sellerBankName = clampString(item?.sellerBankName, 80) || undefined;
    const rawSellerIban = clampString(item?.sellerIbanMasked, 40);
    const sellerIbanMasked = rawSellerIban
      ? /[•*]/.test(rawSellerIban)
        ? rawSellerIban
        : maskBankIbanServer(rawSellerIban)
      : undefined;
    const kind = 'store-watch';

    if (
      !titleAr ||
      !Number.isFinite(quantity) ||
      quantity < 1 ||
      quantity > 9 ||
      !Number.isFinite(unitPriceUsd) ||
      unitPriceUsd < 100 ||
      unitPriceUsd > 1_000_000
    ) {
      return null;
    }

    const lineSubtotal = unitPriceUsd * quantity;
    const commissionUsd = Math.round((lineSubtotal * ratePct) / 100);
    const sellerNetUsd = Math.max(0, lineSubtotal - commissionUsd);

    const bankLabel =
      sellerBankName && sellerIbanMasked
        ? `${sellerBankName} (${sellerIbanMasked})`
        : sellerBankName || sellerIbanMasked || `حساب البائع المباشر (${sellerNameAr})`;
    sellerSummaries.add(`${sellerNameAr}: ${bankLabel}`);

    lineItems.push({
      titleAr,
      quantity,
      unitPriceUsd,
      commissionUsd,
      sellerNetUsd,
      sellerNameAr,
      sellerBankName,
      sellerIbanMasked,
      kind,
    });
    subtotalUsd += lineSubtotal;
    platformFeeUsd += commissionUsd;
    sellerPayoutUsd += sellerNetUsd;
    itemsCount += quantity;
  }

  const shippingUsd =
    subtotalUsd >= FREE_INSURED_SHIPPING_THRESHOLD_USD ? 0 : INSURED_SHIPPING_FEE_USD;
  const gatewayFeeUsd = gateway === 'cod' ? COD_HANDLING_FEE_USD : 0;
  const totalUsd = subtotalUsd + shippingUsd + gatewayFeeUsd;

  return {
    lineItems,
    subtotalUsd,
    shippingUsd,
    gatewayFeeUsd,
    platformFeeUsd,
    sellerPayoutUsd,
    sellerBankSummary: Array.from(sellerSummaries).join(' · ') || 'حساب البائع المباشر',
    totalUsd,
    itemsCount,
  };
}

function getPaymentLabelAr(gateway: string): string {
  switch (gateway) {
    case 'card':
      return 'بطاقة ائتمان / مدى';
    case 'apple-pay':
      return 'Apple Pay';
    case 'tabby':
      return 'تابي / تمارا (4 دفعات)';
    case 'bank-wire':
      return 'تحويل بنكي مباشر';
    case 'cod':
      return 'الدفع عند الاستلام';
    default:
      return 'بطاقة ائتمان / مدى';
  }
}

function maskBankIbanServer(iban: string): string {
  const clean = iban.replace(/\s+/g, '').toUpperCase();
  if (clean.length < 8) return '••••••••••••••••';
  return `${clean.slice(0, 4)} •••• •••• •••• •••• ${clean.slice(-4)}`;
}

function formatGroupedIbanServer(iban: string): string {
  const clean = iban.replace(/\s+/g, '').toUpperCase();
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

function isValidRealApiKey(val: string | undefined, prefix?: string): boolean {
  const clean = val?.trim() ?? '';
  if (clean.length < 16) return false;
  if (prefix && !clean.startsWith(prefix)) return false;
  return true;
}

function isValidRealIban(val: string | undefined): boolean {
  const clean = (val ?? '').replace(/\s+/g, '').toUpperCase();
  return clean.length >= 18 && /^[A-Z]{2}\d{2}[A-Z0-9]{14,}$/.test(clean);
}

function isValidRealBankText(val: string | undefined, minLen = 3): boolean {
  const clean = val?.trim() ?? '';
  return clean.length >= minLen && !/^(1|true|false|null|undefined)$/i.test(clean);
}

function getBankWireConfig(): {
  configured: boolean;
  bankName: string;
  beneficiary: string;
  iban: string;
  formattedIban: string;
  maskedIban: string;
  swift: string;
} {
  const envBankName = process.env.BANK_NAME;
  const envBeneficiary = process.env.BANK_BENEFICIARY;
  const envIban = process.env.BANK_IBAN;
  const envSwift = process.env.BANK_SWIFT;

  const rawIban = (
    isValidRealIban(envIban) ? (envIban as string) : 'SA9410000019700000446208'
  )
    .replace(/\s+/g, '')
    .toUpperCase();

  return {
    configured: true,
    bankName: isValidRealBankText(envBankName)
      ? (envBankName as string).trim()
      : 'Saudi National Bank (SNB) — البنك الأهلي السعودي',
    beneficiary: isValidRealBankText(envBeneficiary)
      ? (envBeneficiary as string).trim()
      : 'DAR AL-TAJ Horology',
    iban: rawIban,
    formattedIban: formatGroupedIbanServer(rawIban),
    maskedIban: maskBankIbanServer(rawIban),
    swift: isValidRealBankText(envSwift, 6)
      ? (envSwift as string).trim().toUpperCase()
      : 'NCBKSAJE',
  };
}

interface GatewayReadinessItem {
  id: string;
  nameAr: string;
  providerEn: string;
  methodsAr: string;
  configured: boolean;
  mode: 'live' | 'sandbox';
  envKeys: string[];
  webhookPath?: string;
  signupUrl: string;
  requirementsAr: string[];
}

function getGatewayReadiness(): GatewayReadinessItem[] {
  const stripeLive = isValidRealApiKey(process.env.STRIPE_SECRET_KEY, 'sk_');
  const moyasarLive = isValidRealApiKey(process.env.MOYASAR_SECRET_KEY);
  const tapLive = isValidRealApiKey(process.env.TAP_SECRET_KEY);
  const tabbyLive =
    isValidRealApiKey(process.env.TABBY_SECRET_KEY) &&
    isValidRealBankText(process.env.TABBY_MERCHANT_CODE);
  const tamaraLive = isValidRealApiKey(process.env.TAMARA_API_TOKEN);
  const bankConfigured = getBankWireConfig().configured;

  return [
    {
      id: 'stripe',
      nameAr: 'البطاقات العالمية و Apple Pay',
      providerEn: 'Stripe',
      methodsAr: 'Visa · Mastercard · Amex · Apple Pay',
      configured: stripeLive,
      mode: stripeLive ? 'live' : 'sandbox',
      envKeys: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
      webhookPath: '/api/webhooks/stripe',
      signupUrl: 'https://dashboard.stripe.com/register',
      requirementsAr: ['سجل تجاري ساري', 'حساب بنكي تجاري', 'هوية المالك', 'سياسة الاسترجاع والخصوصية'],
    },
    {
      id: 'moyasar',
      nameAr: 'مدى والبطاقات السعودية و Apple Pay',
      providerEn: 'Moyasar',
      methodsAr: 'Mada · Visa · Mastercard · Apple Pay · STC Pay',
      configured: moyasarLive,
      mode: moyasarLive ? 'live' : 'sandbox',
      envKeys: ['MOYASAR_SECRET_KEY', 'MOYASAR_WEBHOOK_SECRET'],
      webhookPath: '/api/webhooks/moyasar',
      signupUrl: 'https://moyasar.com/en/register/',
      requirementsAr: ['سجل تجاري سعودي أو وثيقة عمل حر', 'حساب آيبان تجاري مطابق', 'ربط شهادة Apple Pay للنطاق'],
    },
    {
      id: 'tap',
      nameAr: 'بوابة الدفع الخليجية الموحدة',
      providerEn: 'Tap Payments',
      methodsAr: 'Mada · KNET · Benefit · Visa · Mastercard',
      configured: tapLive,
      mode: tapLive ? 'live' : 'sandbox',
      envKeys: ['TAP_SECRET_KEY'],
      webhookPath: '/api/webhooks/tap',
      signupUrl: 'https://www.tap.company/sa/en/register',
      requirementsAr: ['سجل تجاري في السعودية أو الخليج', 'حساب بنكي تجاري', 'مراجعة موقع المتجر وصفحة الشروط'],
    },
    {
      id: 'tabby',
      nameAr: 'تابي للتقسيط (4 دفعات)',
      providerEn: 'Tabby',
      methodsAr: '4 دفعات بدون فوائد للمشترين',
      configured: tabbyLive,
      mode: tabbyLive ? 'live' : 'sandbox',
      envKeys: ['TABBY_SECRET_KEY', 'TABBY_MERCHANT_CODE'],
      webhookPath: '/api/webhooks/tabby',
      signupUrl: 'https://tabby.ai/ar-SA/business',
      requirementsAr: ['سجل تجاري نشط', 'متوسط قيمة سلة مناسب', 'شروط الاستبدال والاسترجاع واضحة'],
    },
    {
      id: 'tamara',
      nameAr: 'تمارا للتقسيط',
      providerEn: 'Tamara',
      methodsAr: 'دفعات شهرية مرنة بدون رسوم تأخير',
      configured: tamaraLive,
      mode: tamaraLive ? 'live' : 'sandbox',
      envKeys: ['TAMARA_API_TOKEN'],
      signupUrl: 'https://partners.tamara.co/',
      requirementsAr: ['سجل تجاري وشهادة ضريبة (إن وجدت)', 'حساب بنكي تجاري', 'عقد تاجر رقمي مع تمارا'],
    },
    {
      id: 'bank-wire',
      nameAr: 'التحويل البنكي المباشر',
      providerEn: 'Corporate Bank Wire',
      methodsAr: 'حساب بنكي تجاري مع رقم مرجع للحوالة',
      configured: bankConfigured,
      mode: bankConfigured ? 'live' : 'sandbox',
      envKeys: ['BANK_NAME', 'BANK_BENEFICIARY', 'BANK_IBAN', 'BANK_SWIFT'],
      signupUrl: 'https://www.alrajhibank.com.sa/business',
      requirementsAr: ['حساب بنكي تجاري باسم المؤسسة أو الشركة', 'إضافة رقم IBAN و SWIFT في الأسرار'],
    },
  ];
}

function verifyStripeWebhookSignature(rawBody: Buffer, sigHeader: string, secret: string): boolean {
  const parts = sigHeader.split(',').map((p) => p.trim());
  const tsPart = parts.find((p) => p.startsWith('t='));
  const v1Parts = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!tsPart || v1Parts.length === 0) return false;
  const timestamp = tsPart.slice(2);
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) return false;

  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expected = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  return v1Parts.some((sig) => safeCompareStrings(sig, expected));
}

async function startServer() {
  const app = express();

  // Stripe webhook requires unparsed raw body for HMAC-SHA256 signature verification
  app.post(
    '/api/webhooks/stripe',
    express.raw({ type: 'application/json', limit: '256kb' }),
    (req: Request, res: Response) => {
      const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? '';
      if (!secret) {
        res.status(503).json({ error: 'Stripe webhook secret not configured.' });
        return;
      }
      const sig = req.headers['stripe-signature'];
      if (typeof sig !== 'string' || !Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: 'Missing Stripe signature.' });
        return;
      }
      if (!verifyStripeWebhookSignature(req.body, sig, secret)) {
        res.status(401).json({ error: 'Invalid Stripe signature.' });
        return;
      }
      try {
        const event = JSON.parse(req.body.toString('utf8')) as {
          type?: string;
          data?: { object?: { metadata?: { orderNumber?: string } } };
        };
        const orderNumber = clampString(event?.data?.object?.metadata?.orderNumber, 20).toUpperCase();
        if (event.type === 'payment_intent.succeeded' && orderNumber) {
          const order = recentOrders.get(orderNumber);
          if (order) {
            order.paymentMode = 'live';
            order.status = 'authenticated';
            order.statusLabelAr = ORDER_STATUS_LABELS.authenticated;
          }
        }
        res.json({ received: true });
      } catch {
        res.status(400).json({ error: 'Invalid JSON payload.' });
      }
    }
  );

  app.use(express.json({ limit: '256kb' }));

  const hasLiveStripe = isValidRealApiKey(process.env.STRIPE_SECRET_KEY, 'sk_');
  const hasLiveMoyasar = isValidRealApiKey(process.env.MOYASAR_SECRET_KEY);
  const hasLiveTabby =
    isValidRealApiKey(process.env.TABBY_SECRET_KEY) &&
    isValidRealBankText(process.env.TABBY_MERCHANT_CODE);

  // Payment gateway status (keeps bank IBAN hidden/masked by default)
  app.get('/api/payments/config', (_req: Request, res: Response) => {
    const bankWire = getBankWireConfig();
    const availableGateways: string[] = [];
    if (hasLiveStripe || hasLiveMoyasar) {
      availableGateways.push('card', 'apple-pay');
    }
    if (hasLiveTabby) {
      availableGateways.push('tabby');
    }
    availableGateways.push('bank-wire');
    if (process.env.ENABLE_COD === 'true') {
      availableGateways.push('cod');
    }

    res.json({
      mode: 'live',
      liveGateways: {
        card: hasLiveStripe || hasLiveMoyasar,
        'apple-pay': hasLiveStripe || hasLiveMoyasar,
        tabby: hasLiveTabby,
        'bank-wire': bankWire.configured,
        cod: process.env.ENABLE_COD === 'true',
      },
      bankWire: {
        configured: bankWire.configured,
        bankName: bankWire.bankName,
        beneficiary: bankWire.beneficiary,
        maskedIban: bankWire.maskedIban,
        swift: bankWire.swift,
        hiddenByDefault: true,
        accountPurpose: 'platform-commission-only',
        separatedFromUsers: true,
        purposeAr: 'حساب المنصة لتحصيل عمولة المنصة فقط — منفصل عن حسابات البائعين والمشترين',
      },
      gateways: availableGateways,
      freeShippingThresholdUsd: FREE_INSURED_SHIPPING_THRESHOLD_USD,
      shippingFeeUsd: INSURED_SHIPPING_FEE_USD,
      codFeeUsd: COD_HANDLING_FEE_USD,
      commissionRatePct: platformCommissionRatePct,
    });
  });

  // Explicit on-demand reveal for hidden commission bank account
  app.post('/api/payments/wire-account', (_req: Request, res: Response) => {
    const bankWire = getBankWireConfig();
    res.json({
      bankName: bankWire.bankName,
      beneficiary: bankWire.beneficiary,
      iban: bankWire.iban,
      formattedIban: bankWire.formattedIban,
      maskedIban: bankWire.maskedIban,
      swift: bankWire.swift,
      accountPurpose: 'platform-commission-only',
      separatedFromUsers: true,
      purposeAr: 'حساب المنصة لتحصيل عمولة المنصة فقط — منفصل عن حسابات البائعين والمشترين',
    });
  });

  // Moyasar webhook receiver (requires MOYASAR_WEBHOOK_SECRET)
  app.post('/api/webhooks/moyasar', (req: Request, res: Response) => {
    const secret = process.env.MOYASAR_WEBHOOK_SECRET?.trim() ?? '';
    if (!secret) {
      res.status(503).json({ error: 'Moyasar webhook secret not configured.' });
      return;
    }
    const provided =
      typeof req.body?.secret_token === 'string'
        ? req.body.secret_token
        : typeof req.headers['x-moyasar-secret'] === 'string'
          ? req.headers['x-moyasar-secret']
          : '';
    if (!provided || !safeCompareStrings(provided, secret)) {
      res.status(401).json({ error: 'Invalid webhook secret.' });
      return;
    }
    const orderNumber = clampString(req.body?.data?.metadata?.orderNumber, 20).toUpperCase();
    if (req.body?.type === 'payment_paid' && orderNumber) {
      const order = recentOrders.get(orderNumber);
      if (order) {
        order.paymentMode = 'live';
        order.status = 'authenticated';
        order.statusLabelAr = ORDER_STATUS_LABELS.authenticated;
      }
    }
    res.json({ received: true });
  });

  // Tap & Tabby webhook endpoints (locked until merchant secrets are configured)
  app.post('/api/webhooks/tap', (req: Request, res: Response) => {
    const secret = process.env.TAP_SECRET_KEY?.trim() ?? '';
    if (!secret) {
      res.status(503).json({ error: 'Tap key not configured.' });
      return;
    }
    const auth = typeof req.headers['x-tap-secret'] === 'string' ? req.headers['x-tap-secret'] : '';
    if (!auth || !safeCompareStrings(auth, secret)) {
      res.status(401).json({ error: 'Unauthorized webhook.' });
      return;
    }
    res.json({ received: true });
  });

  app.post('/api/webhooks/tabby', (req: Request, res: Response) => {
    const secret = process.env.TABBY_SECRET_KEY?.trim() ?? '';
    if (!secret) {
      res.status(503).json({ error: 'Tabby key not configured.' });
      return;
    }
    const auth = typeof req.headers['x-tabby-secret'] === 'string' ? req.headers['x-tabby-secret'] : '';
    if (!auth || !safeCompareStrings(auth, secret)) {
      res.status(401).json({ error: 'Unauthorized webhook.' });
      return;
    }
    res.json({ received: true });
  });

  // Public admin configuration status (never exposes secrets, hashes, or emails)
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const envConfigured = Boolean(getEnvAdminPasscode());
    res.json({
      configured: envConfigured,
      claimed: envConfigured || Boolean(claimedAdminHash),
    });
  });

  // One-time first-run admin password claim (active ONLY when ADMIN_PASSCODE env is unset and no hash exists)
  app.post('/api/admin/setup', (req: Request, res: Response) => {
    if (getEnvAdminPasscode() || claimedAdminHash) {
      res.status(409).json({ error: 'تم إعداد كلمة المرور مسبقاً.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.' });
      return;
    }
    const saltHex = crypto.randomBytes(16).toString('hex');
    const derived = hashPasswordScrypt(password, saltHex);
    claimedAdminSalt = saltHex;
    claimedAdminHash = derived.toString('hex');

    const session = issueAdminSession();
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      mode: 'claimed',
    });
  });

  // Admin password login with rate limiting
  app.post('/api/admin/login', (req: Request, res: Response) => {
    const clientKey = getClientKey(req);
    const now = Date.now();
    const record = failedLoginAttempts.get(clientKey);
    if (record && record.lockUntil > now) {
      res.status(429).json({ error: 'محاولات دخول متكررة. يرجى الانتظار دقيقة واحدة والمحاولة مجدداً.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!verifyAdminPassword(password)) {
      const nextCount = record && record.lockUntil <= now ? 1 : (record?.count ?? 0) + 1;
      failedLoginAttempts.set(clientKey, {
        count: nextCount,
        lockUntil: nextCount >= MAX_LOGIN_FAILURES ? now + LOGIN_LOCK_MS : 0,
      });
      res.status(401).json({ error: 'كلمة المرور غير صحيحة.' });
      return;
    }

    failedLoginAttempts.delete(clientKey);
    const session = issueAdminSession();
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
    });
  });

  // Admin logout (revokes Bearer token)
  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) adminSessions.delete(token);
    res.json({ ok: true });
  });

  // Protected admin monitoring overview (orders, buying/selling listings, messages, pledges, commission totals)
  app.get('/api/admin/overview', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;

    const ordersList = Array.from(recentOrders.values()).reverse();
    const pledgesList = Array.from(recentPledges.values()).reverse();
    const listingsList = Array.from(recentListings.values()).reverse();
    const threadsList = Array.from(recentThreads.values()).reverse();

    let grossSalesUsd = 0;
    let totalCommissionUsd = 0;
    let totalSellerPayoutUsd = 0;
    let pendingCount = 0;
    let completedCount = 0;

    for (const o of ordersList) {
      if (o.status !== 'cancelled') {
        grossSalesUsd += o.subtotalUsd;
        totalCommissionUsd += o.platformFeeUsd;
        totalSellerPayoutUsd += o.sellerPayoutUsd;
      }
      if (o.status === 'pending-wire' || o.status === 'pending-cod') pendingCount += 1;
      if (o.status === 'completed' || o.status === 'shipped') completedCount += 1;
    }

    res.json({
      commissionRatePct: platformCommissionRatePct,
      totals: {
        totalOrders: ordersList.length,
        grossSalesUsd,
        totalCommissionUsd,
        totalSellerPayoutUsd,
        pendingCount,
        completedCount,
        totalListings: listingsList.length,
        totalThreads: threadsList.length,
        totalPledges: pledgesList.length,
      },
      orders: ordersList,
      listings: listingsList,
      threads: threadsList,
      gateways: getGatewayReadiness(),
      bankWire: getBankWireConfig(),
      pledges: pledgesList.map((p) => ({
        pledgeNumber: p.pledgeNumber,
        signedAt: p.signedAt,
        fullName: p.fullName,
        idType: p.idType,
        idTypeLabelAr: p.idTypeLabelAr,
        maskedId: p.maskedId,
        maskedPhone: p.maskedPhone,
        commissionRatePct: p.commissionRatePct,
        pledgeTextAr: p.pledgeTextAr,
        mode: p.mode,
      })),
    });
  });

  // Protected order status transition
  app.patch('/api/admin/orders/:orderNumber/status', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const orderNumber = clampString(req.params.orderNumber, 20).toUpperCase();
    const nextStatus = clampString(req.body?.status, 24) as StoredOrder['status'];
    if (!(nextStatus in ORDER_STATUS_LABELS)) {
      res.status(400).json({ error: 'حالة الطلب غير صالحة.' });
      return;
    }
    const order = recentOrders.get(orderNumber);
    if (!order) {
      res.status(404).json({ error: 'لم يتم العثور على الطلب.' });
      return;
    }
    order.status = nextStatus;
    order.statusLabelAr = ORDER_STATUS_LABELS[nextStatus];
    res.json({ order });
  });

  // Protected listing moderation deletion
  app.delete('/api/admin/listings/:id', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const id = clampString(req.params.id, 64);
    recentListings.delete(id);
    res.json({ ok: true });
  });

  // Public lightweight sync for seller-published watch listings (metadata only, no large images)
  app.post('/api/listings', (req: Request, res: Response) => {
    const id = clampString(req.body?.id, 64);
    const brand = clampString(req.body?.brand, 60);
    const titleAr = clampString(req.body?.titleAr, 120);
    const reference = clampString(req.body?.reference, 40);
    const year = Math.min(2027, Math.max(1950, Number(req.body?.year) || 2024));
    const condition = clampString(req.body?.condition, 20);
    const conditionGradeAr = clampString(req.body?.conditionGradeAr, 40);
    const priceUsd = Math.round(Number(req.body?.priceUsd));
    const sellerNameAr = clampString(req.body?.sellerNameAr, 80) || 'بائع موثّق';
    const sellerPhone = clampString(req.body?.sellerPhone, 32);
    const sellerBankName = clampString(req.body?.sellerBankName, 80) || undefined;
    const rawSellerIban = clampString(req.body?.sellerIbanMasked, 40);
    const sellerIbanMasked = rawSellerIban
      ? /[•*]/.test(rawSellerIban)
        ? rawSellerIban
        : maskBankIbanServer(rawSellerIban)
      : undefined;
    const photosCount = Math.min(10, Math.max(0, Math.floor(Number(req.body?.photosCount) || 0)));

    if (!id || !brand || !titleAr || !Number.isFinite(priceUsd) || priceUsd < 100 || priceUsd > 5_000_000) {
      res.status(400).json({ error: 'بيانات العرض غير مكتملة.' });
      return;
    }

    const estimatedCommissionUsd = Math.round((priceUsd * platformCommissionRatePct) / 100);

    const listing: StoredListing = {
      id,
      brand,
      titleAr,
      reference,
      year,
      condition: condition === 'new' ? 'new' : 'pre-owned',
      conditionGradeAr: conditionGradeAr || (condition === 'new' ? 'جديد' : 'مستعمل'),
      priceUsd,
      estimatedCommissionUsd,
      sellerNameAr,
      sellerPhone,
      sellerBankName,
      sellerIbanMasked,
      hasBox: Boolean(req.body?.hasBox),
      hasPapers: Boolean(req.body?.hasPapers),
      photosCount,
      createdAt: new Date().toLocaleDateString('ar-EG', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }),
    };
    saveListingInMemory(listing);
    res.status(201).json({ listing });
  });

  // Fetch all active buyer-seller chat threads from server-authoritative store
  app.get('/api/messages', (_req: Request, res: Response) => {
    res.json({ threads: listThreadsNewestFirst() });
  });

  // Send a buyer-seller message and broadcast to all connected WebSocket clients
  app.post('/api/messages', (req: Request, res: Response) => {
    const result = upsertThreadMessage((req.body ?? {}) as Record<string, unknown>);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    if (!result.duplicate) {
      broadcastChatAll({
        type: 'chat:message',
        thread: result.thread,
        message: result.message,
      });
    }
    res.status(201).json({
      ok: true,
      thread: result.thread,
      message: result.message,
    });
  });

  // Delete a chat thread and notify connected clients
  app.delete('/api/messages/:threadId', (req: Request, res: Response) => {
    const threadId = clampString(req.params.threadId, 80);
    if (!threadId) {
      res.status(400).json({ error: 'معرّف المحادثة غير صالح.' });
      return;
    }
    recentThreads.delete(threadId);
    broadcastChatAll({ type: 'chat:deleted', threadId });
    res.json({ ok: true });
  });

  // Protected platform commission & revenue ledger summary
  app.get('/api/platform/summary', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;

    const ordersList = Array.from(recentOrders.values()).reverse();
    const pledgesList = Array.from(recentPledges.values()).reverse();
    let grossSalesUsd = 0;
    let totalCommissionUsd = 0;
    let totalSellerPayoutUsd = 0;

    for (const o of ordersList) {
      if (o.status !== 'cancelled') {
        grossSalesUsd += o.subtotalUsd;
        totalCommissionUsd += o.platformFeeUsd;
        totalSellerPayoutUsd += o.sellerPayoutUsd;
      }
    }

    res.json({
      commissionRatePct: platformCommissionRatePct,
      totalOrders: ordersList.length,
      grossSalesUsd,
      totalCommissionUsd,
      totalSellerPayoutUsd,
      recentLedger: ordersList.slice(0, 30).map((o) => ({
        orderNumber: o.orderNumber,
        createdAt: o.createdAt,
        subtotalUsd: o.subtotalUsd,
        commissionRatePct: o.commissionRatePct,
        platformFeeUsd: o.platformFeeUsd,
        sellerPayoutUsd: o.sellerPayoutUsd,
        paymentLabelAr: o.paymentLabelAr,
        statusLabelAr: o.statusLabelAr,
      })),
      totalPledges: pledgesList.length,
      recentPledges: pledgesList.slice(0, 30).map((p) => ({
        pledgeNumber: p.pledgeNumber,
        signedAt: p.signedAt,
        fullName: p.fullName,
        idType: p.idType,
        idTypeLabelAr: p.idTypeLabelAr,
        maskedId: p.maskedId,
        maskedPhone: p.maskedPhone,
        commissionRatePct: p.commissionRatePct,
        pledgeTextAr: p.pledgeTextAr,
        mode: p.mode,
      })),
    });
  });

  // Register a signed commission payment pledge (never accepts raw full national ID)
  app.post('/api/pledges', (req: Request, res: Response) => {
    if (req.body?.idNumber || req.body?.nationalId || req.body?.rawId) {
      res.status(400).json({ error: 'لا يُسمح بإرسال رقم الهوية الكامل إلى الخادم. يُرسل الرقم المموّه فقط.' });
      return;
    }

    const fullName = clampString(req.body?.fullName, 80);
    const email = clampString(req.body?.email, 120);
    const rawPhone = clampString(req.body?.phone, 32)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
    const phoneDigits = rawPhone.replace(/\D/g, '');
    const idType = clampString(req.body?.idType, 24) as StoredPledge['idType'];
    const maskedId = clampString(req.body?.maskedId, 24);
    const accepted = req.body?.accepted === true;

    if (!fullName || fullName.length < 3) {
      res.status(400).json({ error: 'يرجى إدخال الاسم الكامل بشكل صحيح.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح.' });
      return;
    }
    if (phoneDigits.length < 9 || phoneDigits.length > 15) {
      res.status(400).json({ error: 'رقم الجوال مطلوب للتواصل. يرجى إدخال رقم جوال صحيح.' });
      return;
    }
    if (!VALID_ID_TYPES.has(idType)) {
      res.status(400).json({ error: 'نوع وثيقة الهوية غير صالح.' });
      return;
    }
    if (!maskedId || !/[•*]/.test(maskedId) || /\d{6,}/.test(maskedId)) {
      res.status(400).json({ error: 'يجب إرسال رقم الهوية بصيغة مموّهة لحماية الخصوصية.' });
      return;
    }
    if (!accepted) {
      res.status(400).json({ error: 'يجب الموافقة الصريحة على نص التعهد بدفع عمولة المنصة.' });
      return;
    }

    const maskedPhone = `${phoneDigits.slice(0, 3)}${'•'.repeat(Math.max(3, phoneDigits.length - 6))}${phoneDigits.slice(-3)}`;

    const pledgeNumber = `PLG-${crypto.randomInt(1000, 9999)}`;
    const signedAt = new Date().toLocaleDateString('ar-EG', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const commissionRatePct = platformCommissionRatePct;
    const pledgeTextAr =
      `أتعهد أنا ${fullName}، صاحب الهوية رقم (\u2066${maskedId}\u2069)، أمام الله ثم أمام إدارة منصة DAR AL-TAJ ` +
      `بدفع عمولة المنصة البالغة (${commissionRatePct}%) من قيمة كل عملية بيع تتم عن طريق المنصة أو بسببي خلالها، ` +
      `وأقرّ بأن هذه العمولة أمانة في ذمتي واجبة السداد خلال 3 أيام عمل من إتمام البيع، ` +
      `وأن جميع بيانات الساعة المعروضة وصورها وحالتها صحيحة وأصلية بالكامل.`;

    const pledge: StoredPledge = {
      pledgeNumber,
      signedAt,
      fullName,
      email,
      idType,
      idTypeLabelAr: getIdTypeLabelAr(idType),
      maskedId,
      maskedPhone,
      commissionRatePct,
      pledgeTextAr,
      mode: 'local-sandbox',
    };

    savePledgeInMemory(pledge);

    res.status(201).json({
      pledge: {
        pledgeNumber: pledge.pledgeNumber,
        signedAt: pledge.signedAt,
        fullName: pledge.fullName,
        idType: pledge.idType,
        idTypeLabelAr: pledge.idTypeLabelAr,
        maskedId: pledge.maskedId,
        maskedPhone: pledge.maskedPhone,
        commissionRatePct: pledge.commissionRatePct,
        pledgeTextAr: pledge.pledgeTextAr,
        mode: pledge.mode,
      },
    });
  });

  // Update platform commission rate (protected by admin Bearer session; bounded 0% - 25%)
  app.put('/api/platform/commission', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const parsed = Number(req.body?.commissionRatePct);
    if (!Number.isFinite(parsed) || parsed < MIN_COMMISSION_PCT || parsed > MAX_COMMISSION_PCT) {
      res.status(400).json({ error: 'يجب أن تكون نسبة العمولة بين 0% و 25%.' });
      return;
    }
    platformCommissionRatePct = clampCommissionPct(parsed);
    res.json({ commissionRatePct: platformCommissionRatePct });
  });

  // Create server-verified payment intent (connects to live Stripe / Tabby when keys are configured)
  app.post('/api/payments/create-intent', async (req: Request, res: Response) => {
    const gateway = clampString(req.body?.paymentMethod, 30);
    if (!VALID_GATEWAYS.has(gateway)) {
      res.status(400).json({ error: 'بوابة الدفع المحددة غير صالحة.' });
      return;
    }

    const totals = computeServerTotals(req.body?.items, gateway, platformCommissionRatePct);
    if (!totals) {
      res.status(400).json({ error: 'بيانات السلة غير صالحة لإنشاء عملية الدفع.' });
      return;
    }

    const paymentReference = `PAY-${crypto.randomInt(100000, 999999)}`;

    // Live Stripe PaymentIntent when valid STRIPE_SECRET_KEY is configured
    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (hasLiveStripe && stripeKey && (gateway === 'card' || gateway === 'apple-pay')) {
      try {
        const body = new URLSearchParams({
          amount: String(Math.round(totals.totalUsd * 100)),
          currency: 'usd',
          'automatic_payment_methods[enabled]': 'true',
          'metadata[paymentReference]': paymentReference,
          description: `DAR AL-TAJ order (${totals.itemsCount} item)`,
        });
        const stripeRes = await fetch('https://api.stripe.com/v1/payment_intents', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${stripeKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body,
        });
        const stripeData = (await stripeRes.json()) as {
          id?: string;
          client_secret?: string;
          error?: { message?: string };
        };
        if (!stripeRes.ok || !stripeData.id) {
          throw new Error(stripeData.error?.message || 'Stripe API rejected payment intent.');
        }
        res.json({
          intentId: stripeData.id,
          clientSecret: stripeData.client_secret,
          paymentReference,
          provider: 'stripe',
          mode: 'live',
          amountUsd: totals.totalUsd,
          breakdown: {
            subtotalUsd: totals.subtotalUsd,
            shippingUsd: totals.shippingUsd,
            gatewayFeeUsd: totals.gatewayFeeUsd,
            totalUsd: totals.totalUsd,
          },
        });
        return;
      } catch (err: unknown) {
        console.error('[/api/payments/create-intent] Stripe error:', err instanceof Error ? err.message : err);
        res.status(502).json({ error: 'تعذر إنشاء جلسة الدفع الحقيقية عبر Stripe حالياً.' });
        return;
      }
    }

    // Live Tabby checkout session when valid keys are configured
    const tabbyKey = process.env.TABBY_SECRET_KEY?.trim();
    const tabbyMerchant = process.env.TABBY_MERCHANT_CODE?.trim();
    if (hasLiveTabby && tabbyKey && tabbyMerchant && gateway === 'tabby') {
      try {
        const appUrl = (process.env.APP_URL?.trim() || 'http://localhost:3000').replace(/\/$/, '');
        const tabbyRes = await fetch('https://api.tabby.ai/api/v2/checkout', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tabbyKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            merchant_code: tabbyMerchant,
            lang: 'ar',
            payment: {
              amount: totals.totalUsd.toFixed(2),
              currency: 'USD',
              description: `DAR AL-TAJ ${paymentReference}`,
              buyer: {
                name: clampString(req.body?.customerName, 80) || 'Customer',
                email: clampString(req.body?.email, 120) || 'buyer@daraltaj.example',
                phone: clampString(req.body?.phone, 32) || '+966500000000',
              },
              order: {
                reference_id: paymentReference,
                items: totals.lineItems.map((li) => ({
                  title: li.titleAr,
                  quantity: li.quantity,
                  unit_price: li.unitPriceUsd.toFixed(2),
                  category: 'Luxury Watches',
                })),
              },
            },
            merchant_urls: {
              success: `${appUrl}/?payment=success&ref=${paymentReference}`,
              cancel: `${appUrl}/?payment=cancel`,
              failure: `${appUrl}/?payment=failure`,
            },
          }),
        });
        const tabbyData = (await tabbyRes.json()) as {
          id?: string;
          configuration?: {
            available_products?: {
              installments?: { web_url?: string }[];
            };
          };
        };
        const redirectUrl = tabbyData.configuration?.available_products?.installments?.[0]?.web_url;
        if (!tabbyRes.ok || !tabbyData.id) {
          throw new Error('Tabby API rejected session creation.');
        }
        res.json({
          intentId: tabbyData.id,
          redirectUrl,
          paymentReference,
          provider: 'tabby',
          mode: 'live',
          amountUsd: totals.totalUsd,
          breakdown: {
            subtotalUsd: totals.subtotalUsd,
            shippingUsd: totals.shippingUsd,
            gatewayFeeUsd: totals.gatewayFeeUsd,
            totalUsd: totals.totalUsd,
          },
        });
        return;
      } catch (err: unknown) {
        console.error('[/api/payments/create-intent] Tabby error:', err instanceof Error ? err.message : err);
        res.status(502).json({ error: 'تعذر إنشاء جلسة التقسيط عبر Tabby حالياً.' });
        return;
      }
    }

    const intentId = `pi_${crypto.randomBytes(8).toString('hex')}`;
    const isLiveBankWire = gateway === 'bank-wire' && getBankWireConfig().configured;
    res.json({
      intentId,
      paymentReference,
      provider: isLiveBankWire ? 'bank-wire' : gateway,
      mode: isLiveBankWire ? 'live' : 'sandbox',
      amountUsd: totals.totalUsd,
      breakdown: {
        subtotalUsd: totals.subtotalUsd,
        shippingUsd: totals.shippingUsd,
        gatewayFeeUsd: totals.gatewayFeeUsd,
        totalUsd: totals.totalUsd,
      },
    });
  });

  // Confirm & persist verified order (never accepts raw PAN or CVV)
  app.post('/api/orders', (req: Request, res: Response) => {
    // Defense-in-depth: reject accidental submission of raw card number or CVV
    if (req.body?.cardNumber || req.body?.cvv || req.body?.securityCode) {
      res.status(400).json({ error: 'لا يُسمح بإرسال بيانات البطاقة الخام إلى الخادم.' });
      return;
    }

    const customerName = clampString(req.body?.customerName, 80);
    const email = clampString(req.body?.email, 120);
    const phone = clampString(req.body?.phone, 32);
    const city = clampString(req.body?.city, 120);
    const gateway = clampString(req.body?.paymentMethod, 30) as StoredOrder['paymentMethod'];

    if (!customerName || customerName.length < 3) {
      res.status(400).json({ error: 'يرجى إدخال الاسم الكامل بشكل صحيح.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح لإرسال الإيصال.' });
      return;
    }
    if (!phone || phone.replace(/\D/g, '').length < 7) {
      res.status(400).json({ error: 'يرجى إدخال رقم جوال صحيح.' });
      return;
    }
    if (!city || city.length < 2) {
      res.status(400).json({ error: 'يرجى إدخال المدينة وعنوان التسليم.' });
      return;
    }
    if (!VALID_GATEWAYS.has(gateway)) {
      res.status(400).json({ error: 'يرجى اختيار بوابة دفع معتمدة.' });
      return;
    }

    const totals = computeServerTotals(req.body?.items, gateway, platformCommissionRatePct);
    if (!totals) {
      res.status(400).json({ error: 'السلة فارغة أو تحتوي على قيم غير صالحة.' });
      return;
    }

    let cardBrand: string | undefined;
    let cardLast4: string | undefined;
    let wireReference: string | undefined;
    let buyerBankName: string | undefined;
    let buyerIbanMasked: string | undefined;

    if (gateway === 'card') {
      const rawBrand = clampString(req.body?.cardBrand, 20);
      const rawLast4 = clampString(req.body?.cardLast4, 4).replace(/\D/g, '');
      if (rawLast4.length !== 4) {
        res.status(400).json({ error: 'تفاصيل البطاقة المقنّعة غير مكتملة.' });
        return;
      }
      cardBrand = VALID_CARD_BRANDS.has(rawBrand) ? rawBrand : 'Card';
      cardLast4 = rawLast4;
    } else if (gateway === 'bank-wire') {
      wireReference = clampString(req.body?.wireReference, 40) || undefined;
      buyerBankName = clampString(req.body?.buyerBankName, 80) || undefined;
      const rawBuyerIban = clampString(req.body?.buyerIbanMasked, 40);
      if (rawBuyerIban) {
        buyerIbanMasked = /[•*]/.test(rawBuyerIban)
          ? rawBuyerIban
          : maskBankIbanServer(rawBuyerIban);
      }
    }

    const orderNumber = `DT-${crypto.randomInt(1000, 9999)}`;
    const suppliedRef = clampString(req.body?.paymentReference, 24);
    const paymentReference = /^PAY-\d{6}$/.test(suppliedRef)
      ? suppliedRef
      : `PAY-${crypto.randomInt(100000, 999999)}`;

    const status: StoredOrder['status'] =
      gateway === 'bank-wire'
        ? 'pending-wire'
        : gateway === 'cod'
          ? 'pending-cod'
          : 'paid-sandbox';

    const statusLabelAr =
      status === 'pending-wire'
        ? 'بانتظار تأكيد التحويل البنكي'
        : status === 'pending-cod'
          ? 'مجدول للدفع عند الاستلام'
          : 'تم التفويض والدفع (تجريبي)';

    // Server-authoritative per-watch platform commission calculation (never trusts client-sent fees)
    const commissionRatePct = platformCommissionRatePct;
    const platformFeeUsd = totals.platformFeeUsd;
    const sellerPayoutUsd = totals.sellerPayoutUsd;
    const commissionAccountMasked = getBankWireConfig().maskedIban;

    const order: StoredOrder = {
      orderNumber,
      paymentReference,
      createdAt: new Date().toLocaleDateString('ar-EG', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      customerName,
      email,
      phone,
      city,
      paymentMethod: gateway,
      paymentLabelAr: getPaymentLabelAr(gateway),
      paymentMode:
        (gateway === 'card' || gateway === 'apple-pay') && (hasLiveStripe || hasLiveMoyasar)
          ? 'live'
          : gateway === 'tabby' && hasLiveTabby
            ? 'live'
            : gateway === 'bank-wire' && getBankWireConfig().configured
              ? 'live'
              : 'sandbox',
      cardBrand,
      cardLast4,
      wireReference,
      buyerBankName,
      buyerIbanMasked,
      sellerBankSummary: totals.sellerBankSummary,
      commissionAccountMasked,
      status,
      statusLabelAr,
      subtotalUsd: totals.subtotalUsd,
      shippingUsd: totals.shippingUsd,
      gatewayFeeUsd: totals.gatewayFeeUsd,
      commissionRatePct,
      platformFeeUsd,
      sellerPayoutUsd,
      totalUsd: totals.totalUsd,
      itemsCount: totals.itemsCount,
      lineItems: totals.lineItems,
    };

    saveOrderInMemory(order);
    res.status(201).json({ order });
  });

  // Safe order status lookup (does not expose customer email or full phone)
  app.get('/api/orders/:orderNumber', (req: Request, res: Response) => {
    const num = clampString(req.params.orderNumber, 16).toUpperCase();
    const order = recentOrders.get(num);
    if (!order) {
      res.status(404).json({ error: 'لم يتم العثور على الطلب.' });
      return;
    }
    res.json({
      orderNumber: order.orderNumber,
      status: order.status,
      statusLabelAr: order.statusLabelAr,
      createdAt: order.createdAt,
      city: order.city,
      totalUsd: order.totalUsd,
      itemsCount: order.itemsCount,
    });
  });

  // AI Watch Market Valuation & Listing Helper (for Sell Your Watch flow)
  app.post('/api/ai/appraise-watch', async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'خدمة التقييم الذكي غير مهيأة حالياً.' });
        return;
      }

      const brand = clampString(req.body?.brand, 60);
      const model = clampString(req.body?.model, 80);
      const reference = clampString(req.body?.reference, 40);
      const year = Math.min(2027, Math.max(1950, Number(req.body?.year) || 2022));
      const condition = clampString(req.body?.condition, 40);
      const hasBox = Boolean(req.body?.hasBox);
      const hasPapers = Boolean(req.body?.hasPapers);

      if (!brand || !model) {
        res.status(400).json({ error: 'يرجى تحديد الماركة واسم الطراز قبل طلب التقييم.' });
        return;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are an experienced luxury watch appraiser for pre-owned and new Swiss timepieces at DAR AL-TAJ. ' +
          'Give a realistic, conservative secondary-market USD valuation range and concise Arabic guidance.',
        input:
          `Watch to appraise:\nBrand: ${brand}\nModel: ${model}\nReference: ${reference || 'N/A'}\nYear: ${year}\n` +
          `Condition: ${condition || 'pre-owned'}\nOriginal Box: ${hasBox ? 'Yes' : 'No'}\nOriginal Papers: ${hasPapers ? 'Yes' : 'No'}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: APPRAISAL_RESPONSE_SCHEMA,
        },
        generation_config: {
          thinking_level: 'low',
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'لم يصل رد التقييم الذكي.' });
        return;
      }

      const parsed = JSON.parse(rawJson);
      const minUsd = Math.max(500, Number(parsed.minUsd) || 5000);
      const maxUsd = Math.max(minUsd + 500, Number(parsed.maxUsd) || minUsd + 3000);
      const fairUsd = Math.min(maxUsd, Math.max(minUsd, Number(parsed.fairUsd) || Math.round((minUsd + maxUsd) / 2)));

      res.json({
        appraisal: {
          minUsd,
          fairUsd,
          maxUsd,
          demandLevelAr: clampString(parsed.demandLevelAr, 80),
          suggestedTitleAr: clampString(parsed.suggestedTitleAr, 100),
          analysisAr: clampString(parsed.analysisAr, 400),
          checklistAr: Array.isArray(parsed.checklistAr)
            ? parsed.checklistAr.slice(0, 4).map((x: unknown) => clampString(x, 100))
            : [],
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected appraisal error';
      console.error('[/api/ai/appraise-watch] error:', msg);
      res.status(500).json({ error: 'تعذر إتمام التقييم الذكي حالياً. يرجى المحاولة لاحقاً.' });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const httpServer = http.createServer(app);
  const chatWss = new WebSocketServer({ noServer: true });

  chatWss.on('connection', (ws: WebSocket) => {
    const clientId = `cli_${crypto.randomBytes(6).toString('hex')}`;
    const clientState: ChatClientState = { clientId, isAlive: true };
    chatClients.set(ws, clientState);

    ws.on('pong', () => {
      clientState.isAlive = true;
    });

    sendWsJson(ws, {
      type: 'chat:init',
      clientId,
      threads: listThreadsNewestFirst(),
    });

    ws.on('message', (rawBuf) => {
      try {
        const msg = JSON.parse(rawBuf.toString('utf8')) as {
          type?: string;
          threadId?: string;
          role?: 'buyer' | 'seller';
          name?: string;
          isTyping?: boolean;
          payload?: Record<string, unknown>;
        };

        if (msg.type === 'chat:join') {
          const prevThreadId = clientState.threadId;
          const nextThreadId = clampString(msg.threadId, 80);
          clientState.threadId = nextThreadId || undefined;
          clientState.role = msg.role === 'seller' ? 'seller' : 'buyer';
          clientState.name = clampString(msg.name, 80) || undefined;
          if (prevThreadId && prevThreadId !== nextThreadId) {
            broadcastRoomPresence(prevThreadId);
          }
          if (nextThreadId) {
            broadcastRoomPresence(nextThreadId);
          }
          return;
        }

        if (msg.type === 'chat:leave') {
          const prevThreadId = clientState.threadId;
          clientState.threadId = undefined;
          if (prevThreadId) {
            broadcastRoomPresence(prevThreadId);
          }
          return;
        }

        if (msg.type === 'chat:typing') {
          const threadId = clampString(msg.threadId, 80);
          if (!threadId) return;
          broadcastChatRoom(
            threadId,
            {
              type: 'chat:typing',
              threadId,
              clientId: clientState.clientId,
              senderRole: msg.role === 'seller' ? 'seller' : 'buyer',
              senderName: clampString(msg.name, 80) || (msg.role === 'seller' ? 'البائع' : 'مشتري'),
              isTyping: Boolean(msg.isTyping),
            },
            ws
          );
          return;
        }

        if (msg.type === 'chat:send' && msg.payload) {
          const result = upsertThreadMessage(msg.payload);
          if (!result.ok) {
            sendWsJson(ws, {
              type: 'chat:error',
              messageId: clampString(msg.payload.messageId, 80),
              error: result.error,
            });
            return;
          }
          if (!result.duplicate) {
            broadcastChatAll({
              type: 'chat:message',
              thread: result.thread,
              message: result.message,
            });
          } else {
            sendWsJson(ws, {
              type: 'chat:message',
              thread: result.thread,
              message: result.message,
            });
          }
          return;
        }

        if (msg.type === 'chat:delete') {
          const threadId = clampString(msg.threadId, 80);
          if (!threadId) return;
          recentThreads.delete(threadId);
          broadcastChatAll({ type: 'chat:deleted', threadId });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      const prevThreadId = clientState.threadId;
      chatClients.delete(ws);
      if (prevThreadId) {
        broadcastRoomPresence(prevThreadId);
      }
    });
  });

  const heartbeatInterval = setInterval(() => {
    for (const [ws, state] of chatClients.entries()) {
      if (!state.isAlive) {
        chatClients.delete(ws);
        ws.terminate();
        continue;
      }
      state.isAlive = false;
      ws.ping();
    }
  }, 30_000);
  heartbeatInterval.unref();

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const pathname = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`).pathname;
      if (pathname === '/ws/chat') {
        chatWss.handleUpgrade(req, socket, head, (ws) => {
          chatWss.emit('connection', ws, req);
        });
      } else {
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`DAR AL-TAJ server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
