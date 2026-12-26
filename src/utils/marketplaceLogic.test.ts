import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_WATCH_LISTINGS } from '../data/marketplaceCatalog';
import {
  addItemToCart,
  calculateCartTotal,
  calculatePaymentBreakdown,
  countCartItems,
  detectCardBrand,
  filterAndSortListings,
  formatCardNumber,
  isValidEmail,
  isValidExpiry,
  isValidLuhn,
  updateCartQuantity,
} from './marketplaceLogic';

test('filterAndSortListings filters by condition, brand, search query, and wishlist', () => {
  const preOwnedRolex = filterAndSortListings(INITIAL_WATCH_LISTINGS, {
    condition: 'pre-owned',
    brand: 'Rolex',
    query: 'سبمارينر',
    sort: 'featured',
  });
  assert.equal(preOwnedRolex.length, 1);
  assert.equal(preOwnedRolex[0].reference, '126610LN');

  const onlyFav = filterAndSortListings(INITIAL_WATCH_LISTINGS, {
    condition: 'all',
    brand: 'الكل',
    query: '',
    sort: 'featured',
    wishlistOnly: true,
    wishlistIds: [INITIAL_WATCH_LISTINGS[0].id],
  });
  assert.equal(onlyFav.length, 1);
  assert.equal(onlyFav[0].id, INITIAL_WATCH_LISTINGS[0].id);
});

test('filterAndSortListings sorts by ascending and descending price', () => {
  const asc = filterAndSortListings(INITIAL_WATCH_LISTINGS, {
    condition: 'all',
    brand: 'الكل',
    query: '',
    sort: 'price-asc',
  });
  const desc = filterAndSortListings(INITIAL_WATCH_LISTINGS, {
    condition: 'all',
    brand: 'الكل',
    query: '',
    sort: 'price-desc',
  });
  assert.ok(asc[0].priceUsd <= asc[asc.length - 1].priceUsd);
  assert.ok(desc[0].priceUsd >= desc[desc.length - 1].priceUsd);
});

test('cart add, quantity increment/decrement, removal, and total computation', () => {
  const first = INITIAL_WATCH_LISTINGS[0];
  let cart = addItemToCart([], {
    id: first.id,
    listingId: first.id,
    titleAr: first.titleAr,
    subtitleAr: first.brand,
    priceUsd: first.priceUsd,
    kind: 'store-watch',
  });
  assert.equal(countCartItems(cart), 1);
  assert.equal(calculateCartTotal(cart), first.priceUsd);

  cart = updateCartQuantity(cart, first.id, 1);
  assert.equal(countCartItems(cart), 2);
  assert.equal(calculateCartTotal(cart), first.priceUsd * 2);

  cart = updateCartQuantity(cart, first.id, -2);
  assert.equal(countCartItems(cart), 0);
  assert.equal(calculateCartTotal(cart), 0);
});

test('calculatePaymentBreakdown waives shipping above threshold and adds COD fee', () => {
  const cardHigh = calculatePaymentBreakdown(16800, 'card');
  assert.equal(cardHigh.shippingUsd, 0);
  assert.equal(cardHigh.gatewayFeeUsd, 0);
  assert.equal(cardHigh.totalUsd, 16800);
  assert.equal(cardHigh.installmentUsd, 4200);

  const codLow = calculatePaymentBreakdown(6450, 'cod');
  assert.equal(codLow.shippingUsd, 95);
  assert.equal(codLow.gatewayFeeUsd, 45);
  assert.equal(codLow.totalUsd, 6590);
});

test('card validation, brand detection, formatting, expiry, and email checks work', () => {
  assert.equal(detectCardBrand('4242 4242 4242 4242'), 'Visa');
  assert.equal(detectCardBrand('5555 4444 3333 2222'), 'Mastercard');
  assert.equal(detectCardBrand('4407 9500 0000 0001'), 'Mada');
  assert.equal(detectCardBrand('3782 8224 6310 005'), 'Amex');
  assert.equal(formatCardNumber('4242424242424242'), '4242 4242 4242 4242');
  assert.equal(isValidLuhn('4242 4242 4242 4242'), true);
  assert.equal(isValidLuhn('4242 4242 4242 4243'), false);
  assert.equal(isValidExpiry('12/30'), true);
  assert.equal(isValidExpiry('01/20'), false);
  assert.equal(isValidEmail('buyer@dar-altaj.com'), true);
  assert.equal(isValidEmail('invalid-email'), false);
});

test('calculateSellerCommission computes fee and payout accurately with clamping', async () => {
  const { calculateSellerCommission, calculatePlatformLedgerTotals, clampCommissionRate } = await import('./marketplaceLogic');
  assert.equal(clampCommissionRate(-3), 0);
  assert.equal(clampCommissionRate(40), 25);
  assert.equal(clampCommissionRate(7.5), 7.5);

  const c5 = calculateSellerCommission(16800, 5);
  assert.equal(c5.platformFeeUsd, 840);
  assert.equal(c5.sellerPayoutUsd, 15960);
  assert.equal(c5.platformFeeUsd + c5.sellerPayoutUsd, c5.grossPriceUsd);

  const totals = calculatePlatformLedgerTotals([
    {
      orderNumber: 'DT-1001',
      paymentReference: 'PAY-100001',
      createdAt: '2026-12-25',
      customerName: 'A',
      email: 'a@b.com',
      phone: '0500000000',
      city: 'Riyadh',
      paymentMethod: 'card',
      paymentLabelAr: 'Card',
      paymentMode: 'sandbox',
      status: 'paid-sandbox',
      statusLabelAr: 'Paid',
      subtotalUsd: 10000,
      shippingUsd: 0,
      gatewayFeeUsd: 0,
      commissionRatePct: 5,
      platformFeeUsd: 500,
      sellerPayoutUsd: 9500,
      totalUsd: 10000,
      itemsCount: 1,
      lineItems: [],
    },
    {
      orderNumber: 'DT-1002',
      paymentReference: 'PAY-100002',
      createdAt: '2026-12-25',
      customerName: 'B',
      email: 'b@b.com',
      phone: '0500000001',
      city: 'Dubai',
      paymentMethod: 'tabby',
      paymentLabelAr: 'Tabby',
      paymentMode: 'sandbox',
      status: 'paid-sandbox',
      statusLabelAr: 'Paid',
      subtotalUsd: 20000,
      shippingUsd: 0,
      gatewayFeeUsd: 0,
      commissionRatePct: 7.5,
      platformFeeUsd: 1500,
      sellerPayoutUsd: 18500,
      totalUsd: 20000,
      itemsCount: 1,
      lineItems: [],
    },
  ]);

  assert.equal(totals.totalOrders, 2);
  assert.equal(totals.grossSalesUsd, 30000);
  assert.equal(totals.totalCommissionUsd, 2000);
  assert.equal(totals.totalSellerPayoutUsd, 28000);
});

test('identity validation, masking, pledge text, and seller verification work', async () => {
  const {
    validateIdentityNumber,
    maskIdNumber,
    buildCommissionPledgeText,
    isAccountVerifiedForSelling,
  } = await import('./marketplaceLogic');

  assert.equal(validateIdentityNumber('saudi-national', '1023456789'), true);
  assert.equal(validateIdentityNumber('saudi-national', '2023456789'), false);
  assert.equal(validateIdentityNumber('saudi-iqama', '2023456789'), true);
  assert.equal(validateIdentityNumber('saudi-iqama', '1023456789'), false);
  assert.equal(validateIdentityNumber('gcc-id', '784-1990-1234567-1'), true);
  assert.equal(validateIdentityNumber('passport', 'A1234567'), true);
  assert.equal(validateIdentityNumber('passport', '12'), false);

  assert.equal(maskIdNumber('1023456789'), '10•••••789');
  assert.equal(maskIdNumber('784-1990-1234567-1'), '78••••••••••671');

  const pledgeText = buildCommissionPledgeText({
    fullName: 'أحمد العتيبي',
    maskedId: '10•••••789',
    commissionRatePct: 2.5,
  });
  assert.ok(pledgeText.includes('أحمد العتيبي'));
  assert.ok(pledgeText.includes('10•••••789'));
  assert.ok(pledgeText.includes('2.5%'));
  assert.ok(pledgeText.includes('DAR AL-TAJ'));

  assert.equal(isAccountVerifiedForSelling(null), false);
  assert.equal(
    isAccountVerifiedForSelling({
      id: 'u1',
      provider: 'google-local',
      fullName: 'أحمد العتيبي',
      email: 'ahmed@gmail.com',
      idType: 'saudi-national',
      idNumber: '1023456789',
      maskedId: '10•••••789',
      pledgeAccepted: false,
      createdAt: '2026-12-25',
    }),
    false
  );
  assert.equal(
    isAccountVerifiedForSelling({
      id: 'u1',
      provider: 'google-local',
      fullName: 'أحمد العتيبي',
      email: 'ahmed@gmail.com',
      phone: undefined,
      idType: 'saudi-national',
      idNumber: '1023456789',
      maskedId: '10•••••789',
      pledgeAccepted: true,
      pledgeNumber: 'PLG-1024',
      createdAt: '2026-12-25',
    }),
    false
  );
  assert.equal(
    isAccountVerifiedForSelling({
      id: 'u1',
      provider: 'google-local',
      fullName: 'أحمد العتيبي',
      email: 'ahmed@gmail.com',
      phone: '+966 50 123 4567',
      idType: 'saudi-national',
      idNumber: '1023456789',
      maskedId: '10•••••789',
      pledgeAccepted: true,
      pledgeNumber: 'PLG-1024',
      createdAt: '2026-12-25',
    }),
    true
  );
});

test('mobile validation, WhatsApp/tel contact links, and message threads work', async () => {
  const {
    isValidMobileNumber,
    maskPhoneNumber,
    formatPhoneForWhatsApp,
    buildTelHref,
    buildWhatsAppInquiryUrl,
    appendMessageToThreads,
  } = await import('./marketplaceLogic');

  assert.equal(isValidMobileNumber('0501234567'), true);
  assert.equal(isValidMobileNumber('+966 50 123 4567'), true);
  assert.equal(isValidMobileNumber('٠٥٠١٢٣٤٥٦٧'), true);
  assert.equal(isValidMobileNumber('12345'), false);
  assert.equal(isValidMobileNumber(''), false);

  assert.equal(maskPhoneNumber('0501234567'), '050••••567');
  assert.equal(formatPhoneForWhatsApp('0501234567'), '966501234567');
  assert.equal(formatPhoneForWhatsApp('+971 50 111 2222'), '971501112222');
  assert.equal(buildTelHref('+966 50 123 4567'), 'tel:+966501234567');

  const waUrl = buildWhatsAppInquiryUrl('0501234567', 'رولكس ديت جست', '126333');
  assert.ok(waUrl.startsWith('https://wa.me/966501234567?text='));
  assert.ok(decodeURIComponent(waUrl).includes('126333'));

  const baseMeta = {
    listingId: 'lst-1',
    listingTitleAr: 'رولكس ديت جست',
    listingBrand: 'Rolex',
    listingReference: '126333',
    sellerNameAr: 'خالد',
    sellerPhone: '+966 50 123 4567',
    buyerName: 'سارة',
    buyerPhone: '0559998888',
  };
  let threads = appendMessageToThreads([], baseMeta, {
    id: 'm1',
    senderRole: 'buyer',
    senderName: 'سارة',
    senderPhone: '0559998888',
    body: 'هل الساعة متاحة؟',
    createdAt: '10:00',
  });
  assert.equal(threads.length, 1);
  assert.equal(threads[0].messages.length, 1);

  threads = appendMessageToThreads(threads, baseMeta, {
    id: 'm2',
    senderRole: 'seller',
    senderName: 'خالد',
    senderPhone: '+966 50 123 4567',
    body: 'نعم متاحة',
    createdAt: '10:05',
  });
  assert.equal(threads.length, 1);
  assert.equal(threads[0].messages.length, 2);
  assert.equal(threads[0].messages[1].senderRole, 'seller');
});

test('condition grades and multi-photo gallery helpers work correctly', async () => {
  const {
    WATCH_CONDITION_GRADES,
    getConditionGradeMeta,
    getListingImages,
    promoteImageToCover,
    removeImageAtIndex,
    canAddMoreImages,
    MAX_LISTING_IMAGES,
  } = await import('./marketplaceLogic');

  const ids = WATCH_CONDITION_GRADES.map((g) => g.id);
  assert.deepEqual(ids, ['new', 'excellent', 'very-good', 'good', 'fair', 'poor']);

  assert.equal(getConditionGradeMeta('excellent').shortAr, 'بحالة ممتازة');
  assert.equal(getConditionGradeMeta('very-good').shortAr, 'بحالة جيد جداً');
  assert.equal(getConditionGradeMeta('good').shortAr, 'بحالة جيد');
  assert.equal(getConditionGradeMeta('fair').shortAr, 'بحالة مقبول');
  assert.equal(getConditionGradeMeta('poor').shortAr, 'بحالة سيئة');
  assert.equal(getConditionGradeMeta(undefined, 'new').id, 'new');

  const veryGoodOnly = filterAndSortListings(INITIAL_WATCH_LISTINGS, {
    condition: 'all',
    conditionGrade: 'very-good',
    brand: 'الكل',
    query: '',
    sort: 'featured',
  });
  assert.equal(veryGoodOnly.length, 1);
  assert.equal(veryGoodOnly[0].reference, '310.32.42');

  const multiListing = {
    ...INITIAL_WATCH_LISTINGS[0],
    imageUrl: 'a.jpg',
    imageUrls: ['a.jpg', 'b.jpg', 'c.jpg', 'b.jpg'],
  };
  assert.deepEqual(getListingImages(multiListing), ['a.jpg', 'b.jpg', 'c.jpg']);
  assert.deepEqual(promoteImageToCover(['a.jpg', 'b.jpg', 'c.jpg'], 2), ['c.jpg', 'a.jpg', 'b.jpg']);
  assert.deepEqual(removeImageAtIndex(['a.jpg', 'b.jpg', 'c.jpg'], 1), ['a.jpg', 'c.jpg']);
  assert.equal(canAddMoreImages(3), MAX_LISTING_IMAGES - 3);
  assert.equal(canAddMoreImages(15), 0);
});

test('bank IBAN masking, grouping, and available gateway filtering work', async () => {
  const { maskBankIban, formatGroupedIban, getAvailablePaymentGateways } = await import('./marketplaceLogic');

  assert.equal(maskBankIban('SA9410000019700000446208'), 'SA94 •••• •••• •••• •••• 6208');
  assert.equal(formatGroupedIban('sa9410000019700000446208'), 'SA94 1000 0019 7000 0044 6208');

  const defaultOnly = getAvailablePaymentGateways();
  assert.equal(defaultOnly.length, 1);
  assert.equal(defaultOnly[0].id, 'bank-wire');

  const bankOnly = getAvailablePaymentGateways(['bank-wire']);
  assert.deepEqual(
    bankOnly.map((g) => g.id),
    ['bank-wire']
  );
});

test('real-time chat helpers handle idempotency, server merge, and listing drafts', async () => {
  const {
    appendMessageToThreads,
    upsertIncomingServerThread,
    mergeServerThreads,
    buildChatDraftFromListing,
    getThreadIdForListing,
  } = await import('./marketplaceLogic');

  const meta = {
    listingId: 'watch-chat-1',
    listingTitleAr: 'رولكس دايتونا سيراميك',
    listingBrand: 'Rolex',
    listingReference: '126500LN',
    sellerNameAr: 'معرض النخبة',
    sellerPhone: '0501234567',
    buyerName: 'فهد',
    buyerPhone: '0551112222',
  };

  const msg1 = {
    id: 'msg_1',
    senderRole: 'buyer' as const,
    senderName: 'فهد',
    senderPhone: '0551112222',
    body: 'السلام عليكم، هل الساعة متوفرة؟',
    createdAt: '12:00',
  };

  let threads = appendMessageToThreads([], meta, msg1);
  // Idempotent duplicate message ID must not append twice
  threads = appendMessageToThreads(threads, meta, msg1);
  assert.equal(threads.length, 1);
  assert.equal(threads[0].messages.length, 1);

  const serverReply = {
    ...threads[0],
    updatedAt: '12:02',
    messages: [
      msg1,
      {
        id: 'msg_2',
        senderRole: 'seller' as const,
        senderName: 'معرض النخبة',
        senderPhone: '0501234567',
        body: 'وعليكم السلام، نعم متوفرة وجاهزة للمعاينة',
        createdAt: '12:02',
      },
    ],
  };

  threads = upsertIncomingServerThread(threads, serverReply);
  assert.equal(threads[0].messages.length, 2);
  assert.equal(threads[0].messages[1].senderRole, 'seller');

  // Merge preserves unique threads and deduplicates messages
  const merged = mergeServerThreads(threads, [serverReply]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].messages.length, 2);

  const draft = buildChatDraftFromListing(INITIAL_WATCH_LISTINGS[0], {
    id: 'u1',
    provider: 'google-local',
    fullName: 'سعد',
    email: 'saad@example.com',
    phone: '0508889999',
    idType: 'saudi-national',
    idNumber: '1012345678',
    maskedId: '10•••••678',
    pledgeAccepted: true,
    createdAt: '2026',
  });
  assert.equal(draft.id, getThreadIdForListing(INITIAL_WATCH_LISTINGS[0].id));
  assert.equal(draft.buyerName, 'سعد');
  assert.equal(draft.buyerPhone, '0508889999');
  assert.equal(draft.messages.length, 0);
});

test('separated bank accounts IBAN validation and watch-price commission split work accurately', async () => {
  const {
    normalizeBankIban,
    isValidBankIban,
    formatSellerBankLabel,
    calculateWatchOrderBankSplit,
  } = await import('./marketplaceLogic');

  assert.equal(normalizeBankIban(' sa94 1000-0019 7000 0044 6208 '), 'SA9410000019700000446208');
  assert.equal(isValidBankIban('SA94 1000 0019 7000 0044 6208'), true);
  assert.equal(isValidBankIban('AE070331234567890123456'), true);
  assert.equal(isValidBankIban('12345'), false);

  assert.equal(
    formatSellerBankLabel('سعد العتيبي', 'مصرف الراجحي', 'SA12 •••• •••• •••• •••• 9911'),
    'مصرف الراجحي (SA12 •••• •••• •••• •••• 9911)'
  );
  assert.equal(formatSellerBankLabel('سعد العتيبي'), 'حساب البائع المباشر (سعد العتيبي)');

  const split = calculateWatchOrderBankSplit(
    [
      {
        id: 'w1',
        titleAr: 'رولكس ديت جست 41',
        subtitleAr: 'Rolex · جديد',
        priceUsd: 10000,
        quantity: 1,
        sellerNameAr: 'خالد',
        sellerBankName: 'بنك الرياض',
        sellerIbanMasked: 'SA55 •••• •••• •••• •••• 1122',
        kind: 'store-watch',
      },
      {
        id: 'w2',
        titleAr: 'أوميغا سبيدماستر',
        subtitleAr: 'Omega · مستعمل',
        priceUsd: 4000,
        quantity: 1,
        sellerNameAr: 'سارة',
        sellerBankName: 'مصرف الإنماء',
        sellerIbanMasked: 'SA88 •••• •••• •••• •••• 3344',
        kind: 'store-watch',
      },
    ],
    95,
    45,
    2.5
  );

  // Commission calculated strictly on watch prices (10000*2.5%=250, 4000*2.5%=100), never on shipping/COD fees
  assert.equal(split.watchSubtotalUsd, 14000);
  assert.equal(split.platformCommissionUsd, 350);
  assert.equal(split.sellerWatchPayoutUsd, 13650);
  assert.equal(split.shippingAndFeesUsd, 140);
  assert.equal(split.buyerTotalPayableUsd, 14140);
  assert.equal(split.itemsBreakdown.length, 2);
  assert.equal(split.itemsBreakdown[0].commissionUsd, 250);
  assert.equal(split.itemsBreakdown[0].sellerNetUsd, 9750);
  assert.equal(split.itemsBreakdown[1].commissionUsd, 100);
  assert.equal(split.itemsBreakdown[1].sellerNetUsd, 3900);
  assert.ok(split.sellerAccountsSummary.includes('بنك الرياض'));
  assert.ok(split.sellerAccountsSummary.includes('مصرف الإنماء'));
});

