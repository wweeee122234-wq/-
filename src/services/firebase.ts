import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  DirectMessage,
  MarketplaceOrder,
  MessageThread,
  PledgeRecord,
  UserAccount,
  WatchListing,
} from '../types/marketplace';

export const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity test per Firebase integration guidelines
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `doc_${Date.now()}`;
}

function isHttpOrAssetUrl(url: string): boolean {
  return (
    url.length > 0 &&
    url.length <= 512 &&
    !url.startsWith('data:') &&
    (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('/'))
  );
}

export async function saveUserAccountToFirestore(
  uid: string,
  account: UserAccount,
  pledge?: PledgeRecord
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const publicPath = `users/${safeUid}`;
  const privatePath = `users/${safeUid}/private/info`;

  try {
    const publicRef = doc(db, 'users', safeUid);
    const existingPublic = await getDoc(publicRef);

    const publicPayload: Record<string, unknown> = {
      uid: safeUid,
      displayName: clampStr(account.fullName, 100) || 'عضو دار التاج',
      isVerifiedSeller: Boolean(account.pledgeAccepted),
      createdAt: existingPublic.exists() ? existingPublic.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (account.city?.trim()) {
      publicPayload.city = clampStr(account.city, 60);
    }
    if (account.pledgeNumber?.trim()) {
      publicPayload.pledgeNumber = clampStr(account.pledgeNumber, 32);
    }
    if (typeof account.pledgeCommissionRatePct === 'number') {
      publicPayload.pledgeCommissionRatePct = Math.min(25, Math.max(0, account.pledgeCommissionRatePct));
    }

    await setDoc(publicRef, publicPayload);

    const privateRef = doc(db, 'users', safeUid, 'private', 'info');
    const privatePayload: Record<string, unknown> = {
      ownerId: safeUid,
      email: clampStr(account.email.toLowerCase(), 120),
      phone: clampStr(account.phone || '0000000', 24),
      idType: account.idType,
      maskedId: clampStr(account.maskedId || '••••', 32),
      pledgeAccepted: Boolean(account.pledgeAccepted),
      updatedAt: serverTimestamp(),
    };
    const signedAt = pledge?.signedAt ?? account.pledgeSignedAt;
    if (signedAt) {
      privatePayload.pledgeSignedAt = clampStr(signedAt, 40);
    }
    if (account.bankName?.trim()) {
      privatePayload.bankName = clampStr(account.bankName, 80);
    }
    if (account.bankAccountHolder?.trim()) {
      privatePayload.bankAccountHolder = clampStr(account.bankAccountHolder, 100);
    }
    if (account.maskedIban?.trim()) {
      privatePayload.maskedIban = clampStr(account.maskedIban, 40);
    }

    await setDoc(privateRef, privatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${publicPath} | ${privatePath}`);
  }
}

export async function loadUserAccountFromFirestore(uid: string): Promise<UserAccount | null> {
  const safeUid = sanitizeDocId(uid);
  const publicPath = `users/${safeUid}`;
  const privatePath = `users/${safeUid}/private/info`;

  try {
    const [publicSnap, privateSnap] = await Promise.all([
      getDoc(doc(db, 'users', safeUid)),
      getDoc(doc(db, 'users', safeUid, 'private', 'info')),
    ]);

    if (!publicSnap.exists() || !privateSnap.exists()) return null;
    const pub = publicSnap.data();
    const priv = privateSnap.data();

    return {
      id: safeUid,
      provider: 'google-local',
      fullName: String(pub.displayName ?? ''),
      email: String(priv.email ?? ''),
      phone: String(priv.phone ?? ''),
      city: pub.city ? String(pub.city) : undefined,
      bankName: priv.bankName ? String(priv.bankName) : undefined,
      bankAccountHolder: priv.bankAccountHolder ? String(priv.bankAccountHolder) : undefined,
      maskedIban: priv.maskedIban ? String(priv.maskedIban) : undefined,
      idType: priv.idType,
      idNumber: '',
      maskedId: String(priv.maskedId ?? ''),
      pledgeAccepted: Boolean(priv.pledgeAccepted),
      pledgeNumber: pub.pledgeNumber ? String(pub.pledgeNumber) : undefined,
      pledgeSignedAt: priv.pledgeSignedAt ? String(priv.pledgeSignedAt) : undefined,
      pledgeCommissionRatePct:
        typeof pub.pledgeCommissionRatePct === 'number' ? pub.pledgeCommissionRatePct : undefined,
      createdAt: String(priv.pledgeSignedAt ?? new Date().toLocaleDateString('ar-EG')),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${publicPath} | ${privatePath}`);
  }
}

export async function saveWishlistToFirestore(uid: string, wishlistIds: string[]): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/preferences/store`;
  try {
    const cleanIds = wishlistIds
      .map((id) => sanitizeDocId(id))
      .filter(Boolean)
      .slice(0, 100);
    await setDoc(doc(db, 'users', safeUid, 'preferences', 'store'), {
      ownerId: safeUid,
      wishlistIds: cleanIds,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadWishlistFromFirestore(uid: string): Promise<string[] | null> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/preferences/store`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUid, 'preferences', 'store'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return Array.isArray(data.wishlistIds) ? data.wishlistIds.map(String) : [];
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveListingToFirestore(
  uid: string,
  listing: WatchListing
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeId = sanitizeDocId(listing.id);
  const path = `listings/${safeId}`;
  try {
    const listingRef = doc(db, 'listings', safeId);
    const existingSnap = await getDoc(listingRef);

    const safeUrls = (listing.imageUrls ?? [])
      .map((u) => u.trim())
      .filter(isHttpOrAssetUrl)
      .slice(0, 10);

    const payload: Record<string, unknown> = {
      id: safeId,
      ownerId: safeUid,
      brand: clampStr(listing.brand, 60) || 'Rolex',
      titleAr: clampStr(listing.titleAr, 120) || 'ساعة فاخرة',
      reference: clampStr(listing.reference, 60),
      year: Math.min(2030, Math.max(1950, Math.round(Number(listing.year) || 2024))),
      condition: listing.condition,
      conditionGrade: listing.conditionGrade ?? (listing.condition === 'new' ? 'new' : 'excellent'),
      conditionGradeAr: clampStr(listing.conditionGradeAr, 40) || 'ممتازة',
      priceUsd: Math.min(10000000, Math.max(1, Number(listing.priceUsd) || 1000)),
      hasBox: Boolean(listing.hasBox),
      hasPapers: Boolean(listing.hasPapers),
      caseMaterialAr: clampStr(listing.caseMaterialAr, 80),
      sizeMm: Math.min(70, Math.max(10, Number(listing.sizeMm) || 40)),
      movementAr: clampStr(listing.movementAr, 80),
      descriptionAr: clampStr(listing.descriptionAr, 1200),
      sellerNameAr: clampStr(listing.sellerNameAr, 100),
      createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (listing.sellerBankName?.trim()) {
      payload.sellerBankName = clampStr(listing.sellerBankName, 80);
    }
    if (listing.sellerIbanMasked?.trim()) {
      payload.sellerIbanMasked = clampStr(listing.sellerIbanMasked, 40);
    }
    if (listing.imageUrl && isHttpOrAssetUrl(listing.imageUrl)) {
      payload.imageUrl = listing.imageUrl;
    }
    if (safeUrls.length > 0) {
      payload.imageUrls = safeUrls;
    }

    await setDoc(listingRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteListingFromFirestore(listingId: string): Promise<void> {
  const safeId = sanitizeDocId(listingId);
  const path = `listings/${safeId}`;
  try {
    await deleteDoc(doc(db, 'listings', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadPublicListingsFromFirestore(): Promise<WatchListing[]> {
  const path = 'listings';
  try {
    const q = query(
      collection(db, 'listings'),
      where('condition', 'in', ['new', 'pre-owned']),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        brand: String(data.brand ?? ''),
        titleAr: String(data.titleAr ?? ''),
        reference: String(data.reference ?? ''),
        year: Number(data.year ?? 2024),
        condition: data.condition === 'new' ? 'new' : 'pre-owned',
        conditionGrade: data.conditionGrade,
        conditionGradeAr: String(data.conditionGradeAr ?? ''),
        priceUsd: Number(data.priceUsd ?? 0),
        imageUrl: data.imageUrl ? String(data.imageUrl) : undefined,
        imageUrls: Array.isArray(data.imageUrls) ? data.imageUrls.map(String) : undefined,
        hasBox: Boolean(data.hasBox),
        hasPapers: Boolean(data.hasPapers),
        caseMaterialAr: String(data.caseMaterialAr ?? ''),
        sizeMm: Number(data.sizeMm ?? 40),
        movementAr: String(data.movementAr ?? ''),
        descriptionAr: String(data.descriptionAr ?? ''),
        sellerNameAr: data.sellerNameAr ? String(data.sellerNameAr) : undefined,
        sellerBankName: data.sellerBankName ? String(data.sellerBankName) : undefined,
        sellerIbanMasked: data.sellerIbanMasked ? String(data.sellerIbanMasked) : undefined,
        isUserListing: true,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveOrderToFirestore(
  uid: string,
  order: MarketplaceOrder
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeOrderId = sanitizeDocId(order.orderNumber);
  const path = `orders/${safeOrderId}`;
  try {
    const itemsSummary = order.lineItems
      .slice(0, 20)
      .map((li) => clampStr(`${li.titleAr} × ${li.quantity} ($${li.unitPriceUsd})`, 160));

    const orderPayload: Record<string, unknown> = {
      ownerId: safeUid,
      orderNumber: clampStr(order.orderNumber, 24),
      paymentReference: clampStr(order.paymentReference, 32),
      createdAtLabel: clampStr(order.createdAt, 60),
      customerName: clampStr(order.customerName, 100),
      email: clampStr(order.email.toLowerCase(), 120),
      phone: clampStr(order.phone, 24),
      city: clampStr(order.city, 80),
      paymentMethod: order.paymentMethod,
      paymentLabelAr: clampStr(order.paymentLabelAr, 60),
      paymentMode: order.paymentMode,
      status: order.status,
      statusLabelAr: clampStr(order.statusLabelAr, 80),
      subtotalUsd: Math.max(0, Number(order.subtotalUsd) || 0),
      shippingUsd: Math.max(0, Number(order.shippingUsd) || 0),
      gatewayFeeUsd: Math.max(0, Number(order.gatewayFeeUsd) || 0),
      commissionRatePct: Math.min(25, Math.max(0, Number(order.commissionRatePct) || 0)),
      platformFeeUsd: Math.max(0, Number(order.platformFeeUsd) || 0),
      sellerPayoutUsd: Math.max(0, Number(order.sellerPayoutUsd) || 0),
      totalUsd: Math.max(0, Number(order.totalUsd) || 0),
      itemsCount: Math.min(50, Math.max(1, Math.round(Number(order.itemsCount) || 1))),
      itemsSummary,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (order.buyerBankName?.trim()) {
      orderPayload.buyerBankName = clampStr(order.buyerBankName, 80);
    }
    if (order.buyerIbanMasked?.trim()) {
      orderPayload.buyerIbanMasked = clampStr(order.buyerIbanMasked, 40);
    }
    if (order.sellerBankSummary?.trim()) {
      orderPayload.sellerBankSummary = clampStr(order.sellerBankSummary, 160);
    }
    if (order.commissionAccountMasked?.trim()) {
      orderPayload.commissionAccountMasked = clampStr(order.commissionAccountMasked, 40);
    }

    await setDoc(doc(db, 'orders', safeOrderId), orderPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserOrdersFromFirestore(uid: string): Promise<MarketplaceOrder[]> {
  const safeUid = sanitizeDocId(uid);
  const path = 'orders';
  try {
    const q = query(collection(db, 'orders'), where('ownerId', '==', safeUid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const summary = Array.isArray(data.itemsSummary) ? data.itemsSummary.map(String) : [];
      return {
        orderNumber: String(data.orderNumber ?? d.id),
        paymentReference: String(data.paymentReference ?? ''),
        createdAt: String(data.createdAtLabel ?? ''),
        customerName: String(data.customerName ?? ''),
        email: String(data.email ?? ''),
        phone: String(data.phone ?? ''),
        city: String(data.city ?? ''),
        paymentMethod: data.paymentMethod,
        paymentLabelAr: String(data.paymentLabelAr ?? ''),
        paymentMode: data.paymentMode === 'live' ? 'live' : 'sandbox',
        buyerBankName: data.buyerBankName ? String(data.buyerBankName) : undefined,
        buyerIbanMasked: data.buyerIbanMasked ? String(data.buyerIbanMasked) : undefined,
        sellerBankSummary: data.sellerBankSummary ? String(data.sellerBankSummary) : undefined,
        commissionAccountMasked: data.commissionAccountMasked ? String(data.commissionAccountMasked) : undefined,
        status: data.status,
        statusLabelAr: String(data.statusLabelAr ?? ''),
        subtotalUsd: Number(data.subtotalUsd ?? 0),
        shippingUsd: Number(data.shippingUsd ?? 0),
        gatewayFeeUsd: Number(data.gatewayFeeUsd ?? 0),
        commissionRatePct: Number(data.commissionRatePct ?? 2.5),
        platformFeeUsd: Number(data.platformFeeUsd ?? 0),
        sellerPayoutUsd: Number(data.sellerPayoutUsd ?? 0),
        totalUsd: Number(data.totalUsd ?? 0),
        itemsCount: Number(data.itemsCount ?? 1),
        lineItems: summary.map((title) => ({
          titleAr: title,
          quantity: 1,
          unitPriceUsd: Number(data.subtotalUsd ?? 0),
          kind: 'store-watch' as const,
        })),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveChatMessageToFirestore(
  uid: string,
  thread: Omit<MessageThread, 'messages'>,
  message: DirectMessage
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeThreadId = sanitizeDocId(thread.id);
  const safeMessageId = sanitizeDocId(message.id);
  const threadPath = `users/${safeUid}/chatThreads/${safeThreadId}`;
  const msgPath = `${threadPath}/messages/${safeMessageId}`;

  try {
    const threadRef = doc(db, 'users', safeUid, 'chatThreads', safeThreadId);
    const msgRef = doc(db, 'users', safeUid, 'chatThreads', safeThreadId, 'messages', safeMessageId);
    const existingThreadSnap = await getDoc(threadRef);

    const batch = writeBatch(db);
    if (existingThreadSnap.exists()) {
      batch.update(threadRef, {
        buyerName: clampStr(thread.buyerName, 100) || 'مشتري',
        ...(thread.buyerPhone ? { buyerPhone: clampStr(thread.buyerPhone, 32) } : {}),
        updatedAtLabel: clampStr(thread.updatedAt, 60),
        updatedAt: serverTimestamp(),
      });
    } else {
      const threadPayload: Record<string, unknown> = {
        ownerId: safeUid,
        id: safeThreadId,
        listingId: clampStr(thread.listingId, 128) || 'listing',
        listingTitleAr: clampStr(thread.listingTitleAr, 120) || 'ساعة فاخرة',
        listingBrand: clampStr(thread.listingBrand, 60) || 'DAR AL-TAJ',
        sellerNameAr: clampStr(thread.sellerNameAr, 100) || 'DAR AL-TAJ Horology',
        buyerName: clampStr(thread.buyerName, 100) || 'مشتري',
        updatedAtLabel: clampStr(thread.updatedAt, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (thread.listingReference) {
        threadPayload.listingReference = clampStr(thread.listingReference, 60);
      }
      if (thread.listingImageUrl && isHttpOrAssetUrl(thread.listingImageUrl)) {
        threadPayload.listingImageUrl = thread.listingImageUrl;
      }
      if (thread.sellerPhone) {
        threadPayload.sellerPhone = clampStr(thread.sellerPhone, 32);
      }
      if (thread.buyerPhone) {
        threadPayload.buyerPhone = clampStr(thread.buyerPhone, 32);
      }
      batch.set(threadRef, threadPayload);
    }

    const msgPayload: Record<string, unknown> = {
      ownerId: safeUid,
      id: safeMessageId,
      threadId: safeThreadId,
      senderRole: message.senderRole === 'seller' ? 'seller' : 'buyer',
      senderName: clampStr(message.senderName, 100) || 'عضو',
      body: clampStr(message.body, 1000),
      createdAtLabel: clampStr(message.createdAt, 60),
      createdAt: serverTimestamp(),
    };
    if (message.senderPhone) {
      msgPayload.senderPhone = clampStr(message.senderPhone, 32);
    }

    batch.set(msgRef, msgPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${threadPath} | ${msgPath}`);
  }
}

export async function loadUserChatThreadsFromFirestore(uid: string): Promise<MessageThread[]> {
  const safeUid = sanitizeDocId(uid);
  const threadsPath = `users/${safeUid}/chatThreads`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'chatThreads'),
      where('ownerId', '==', safeUid),
      limit(30)
    );
    const snap = await getDocs(q);
    const results: MessageThread[] = [];

    for (const threadDoc of snap.docs) {
      const data = threadDoc.data();
      const safeThreadId = String(data.id ?? threadDoc.id);
      const msgsQuery = query(
        collection(db, 'users', safeUid, 'chatThreads', safeThreadId, 'messages'),
        where('ownerId', '==', safeUid),
        orderBy('createdAt', 'asc'),
        limit(100)
      );
      const msgsSnap = await getDocs(msgsQuery);
      const messages: DirectMessage[] = msgsSnap.docs.map((m) => {
        const md = m.data();
        return {
          id: String(md.id ?? m.id),
          senderRole: md.senderRole === 'seller' ? 'seller' : 'buyer',
          senderName: String(md.senderName ?? ''),
          senderPhone: md.senderPhone ? String(md.senderPhone) : undefined,
          body: String(md.body ?? ''),
          createdAt: String(md.createdAtLabel ?? ''),
        };
      });

      results.push({
        id: safeThreadId,
        listingId: String(data.listingId ?? ''),
        listingTitleAr: String(data.listingTitleAr ?? ''),
        listingBrand: String(data.listingBrand ?? 'DAR AL-TAJ'),
        listingReference: String(data.listingReference ?? ''),
        listingImageUrl: data.listingImageUrl ? String(data.listingImageUrl) : undefined,
        sellerNameAr: String(data.sellerNameAr ?? ''),
        sellerPhone: String(data.sellerPhone ?? '+966 50 123 4567'),
        buyerName: String(data.buyerName ?? ''),
        buyerPhone: data.buyerPhone ? String(data.buyerPhone) : undefined,
        updatedAt: String(data.updatedAtLabel ?? ''),
        messages,
      });
    }

    return results;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, threadsPath);
  }
}

export async function deleteChatThreadFromFirestore(
  uid: string,
  threadId: string
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeThreadId = sanitizeDocId(threadId);
  const threadPath = `users/${safeUid}/chatThreads/${safeThreadId}`;
  try {
    const msgsQuery = query(
      collection(db, 'users', safeUid, 'chatThreads', safeThreadId, 'messages'),
      where('ownerId', '==', safeUid),
      limit(100)
    );
    const msgsSnap = await getDocs(msgsQuery);
    const batch = writeBatch(db);
    for (const msgDoc of msgsSnap.docs) {
      batch.delete(msgDoc.ref);
    }
    batch.delete(doc(db, 'users', safeUid, 'chatThreads', safeThreadId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, threadPath);
  }
}

