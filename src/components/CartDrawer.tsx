import { useEffect, useState } from 'react';
import {
  X,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  ShieldCheck,
  CreditCard,
  Smartphone,
  CalendarClock,
  Landmark,
  Banknote,
  Copy,
  Check,
  Lock,
  Printer,
  Mail,
  Eye,
  EyeOff,
} from 'lucide-react';
import { CartItem, MarketplaceOrder, PaymentGatewayId, UserAccount } from '../types/marketplace';
import {
  BANK_WIRE_INFO,
  calculateCartTotal,
  calculatePaymentBreakdown,
  calculateWatchOrderBankSplit,
  DEFAULT_PLATFORM_COMMISSION_PCT,
  detectCardBrand,
  digitsOnly,
  extractCardLast4,
  formatCardNumber,
  formatExpiryInput,
  formatUsdPrice,
  FREE_INSURED_SHIPPING_THRESHOLD_USD,
  getAvailablePaymentGateways,
  isValidBankIban,
  isValidEmail,
  isValidExpiry,
  isValidLuhn,
  maskBankIban,
  normalizeBankIban,
} from '../utils/marketplaceLogic';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  account: UserAccount | null;
  commissionRatePct?: number;
  onClose: () => void;
  onUpdateQty: (id: string, delta: number) => void;
  onRemoveItem: (id: string) => void;
  onOrderComplete: (order: MarketplaceOrder) => void;
  onOpenOrders: () => void;
  onSendReceiptViaGmail?: (order: MarketplaceOrder) => void;
}

const GATEWAY_ICONS: Record<PaymentGatewayId, typeof CreditCard> = {
  card: CreditCard,
  'apple-pay': Smartphone,
  tabby: CalendarClock,
  'bank-wire': Landmark,
  cod: Banknote,
};

export function CartDrawer({
  open,
  items,
  account,
  commissionRatePct = DEFAULT_PLATFORM_COMMISSION_PCT,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onOrderComplete,
  onOpenOrders,
  onSendReceiptViaGmail,
}: CartDrawerProps) {
  const [step, setStep] = useState<'bag' | 'checkout' | 'done'>('bag');
  const [customerName, setCustomerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentGatewayId>('bank-wire');

  useEffect(() => {
    if (open && account) {
      setCustomerName((prev) => prev || account.fullName);
      setEmail((prev) => prev || account.email);
      setPhone((prev) => prev || account.phone || '');
      setCity((prev) => prev || account.city || '');
      setBuyerBankName((prev) => prev || account.bankName || '');
      setBuyerIban((prev) => prev || account.iban || '');
    }
  }, [open, account]);

  // Card fields remain strictly in client state and are never sent raw to server
  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');

  // Buyer sending bank details (separated from platform commission account) & bank-wire controls
  const [buyerBankName, setBuyerBankName] = useState('');
  const [buyerIban, setBuyerIban] = useState('');
  const [wireReference, setWireReference] = useState('');
  const [copiedField, setCopiedField] = useState<'iban' | 'swift' | null>(null);
  const [bankWireInfo, setBankWireInfo] = useState(BANK_WIRE_INFO);
  const [availableGatewayIds, setAvailableGatewayIds] = useState<string[]>(['bank-wire']);
  const [liveGateways, setLiveGateways] = useState<Record<string, boolean>>({});
  const [ibanVisible, setIbanVisible] = useState(false);
  const [revealedIban, setRevealedIban] = useState<string | null>(null);
  const [revealedRawIban, setRevealedRawIban] = useState<string | null>(null);
  const [revealingIban, setRevealingIban] = useState(false);

  useEffect(() => {
    if (!open) {
      setIbanVisible(false);
      setRevealedIban(null);
      setRevealedRawIban(null);
      return;
    }
    fetch('/api/payments/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.bankWire) {
          setBankWireInfo({
            bankName: data.bankWire.bankName || BANK_WIRE_INFO.bankName,
            beneficiary: data.bankWire.beneficiary || BANK_WIRE_INFO.beneficiary,
            maskedIban: data.bankWire.maskedIban || BANK_WIRE_INFO.maskedIban,
            swift: data.bankWire.swift || BANK_WIRE_INFO.swift,
            purposeAr: data.bankWire.purposeAr || BANK_WIRE_INFO.purposeAr,
          });
        }
        if (Array.isArray(data?.gateways) && data.gateways.length > 0) {
          const ids = data.gateways as string[];
          setAvailableGatewayIds(ids);
          setPaymentMethod((prev) =>
            ids.includes(prev) ? prev : ((ids[0] as PaymentGatewayId) || 'bank-wire')
          );
        }
        if (data?.liveGateways && typeof data.liveGateways === 'object') {
          setLiveGateways(data.liveGateways as Record<string, boolean>);
        }
      })
      .catch(() => {
        // Retain masked bank details and bank-wire fallback
      });
  }, [open]);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [lastOrder, setLastOrder] = useState<MarketplaceOrder | null>(null);

  if (!open) return null;

  const subtotal = calculateCartTotal(items);
  const breakdown = calculatePaymentBreakdown(subtotal, paymentMethod);
  const bankSplit = calculateWatchOrderBankSplit(
    items,
    breakdown.shippingUsd,
    breakdown.gatewayFeeUsd,
    commissionRatePct
  );
  const cardBrand = detectCardBrand(cardNumber);
  const availableGateways = getAvailablePaymentGateways(availableGatewayIds);

  const copyText = (text: string, field: 'iban' | 'swift') => {
    try {
      navigator.clipboard?.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  const handleWireIbanAction = async (mode: 'toggle' | 'copy') => {
    if (mode === 'toggle' && ibanVisible) {
      setIbanVisible(false);
      return;
    }
    let formatted = revealedIban;
    let raw = revealedRawIban;
    if (!formatted || !raw) {
      setRevealingIban(true);
      try {
        const res = await fetch('/api/payments/wire-account', { method: 'POST' });
        if (res.ok) {
          const data = (await res.json()) as {
            iban?: string;
            formattedIban?: string;
            maskedIban?: string;
            bankName?: string;
            beneficiary?: string;
            swift?: string;
          };
          raw = data.iban || null;
          formatted = data.formattedIban || data.iban || null;
          setRevealedRawIban(raw);
          setRevealedIban(formatted);
        }
      } catch {
        // Ignore network errors cleanly
      } finally {
        setRevealingIban(false);
      }
    }
    if (mode === 'toggle' && formatted) {
      setIbanVisible(true);
    }
    if (mode === 'copy' && (raw || formatted)) {
      copyText(raw || formatted || '', 'iban');
    }
  };

  const handleClose = () => {
    setFormError('');
    setIbanVisible(false);
    setRevealedIban(null);
    setRevealedRawIban(null);
    if (step === 'done') setStep('bag');
    onClose();
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (customerName.trim().length < 3) {
      setFormError('يرجى إدخال الاسم الكامل (3 أحرف على الأقل).');
      return;
    }
    if (!isValidEmail(email)) {
      setFormError('يرجى إدخال بريد إلكتروني صحيح لإرسال الإيصال.');
      return;
    }
    if (digitsOnly(phone).length < 7) {
      setFormError('يرجى إدخال رقم جوال صحيح.');
      return;
    }
    if (city.trim().length < 2) {
      setFormError('يرجى إدخال المدينة وعنوان التسليم.');
      return;
    }

    if (paymentMethod === 'card') {
      if (cardHolder.trim().length < 3) {
        setFormError('يرجى إدخال اسم حامل البطاقة.');
        return;
      }
      if (!isValidLuhn(cardNumber)) {
        setFormError('رقم البطاقة غير صحيح. يمكنك تجربة رقم الاختبار 4242 4242 4242 4242.');
        return;
      }
      if (!isValidExpiry(cardExpiry)) {
        setFormError('تاريخ انتهاء البطاقة غير صالح أو منتهٍ.');
        return;
      }
      const cvvLen = digitsOnly(cardCvv).length;
      if (cvvLen < 3 || cvvLen > 4) {
        setFormError('رمز التحقق CVV يجب أن يتكون من 3 أو 4 أرقام.');
        return;
      }
    }

    if (paymentMethod === 'bank-wire' && buyerIban.trim() && !isValidBankIban(buyerIban)) {
      setFormError('صيغة رقم الآيبان البنكي للمشتري غير صحيحة.');
      return;
    }

    const linePayload = items.map((i) => ({
      titleAr: i.titleAr,
      quantity: i.quantity,
      unitPriceUsd: i.priceUsd,
      sellerNameAr: i.sellerNameAr,
      sellerBankName: i.sellerBankName,
      sellerIbanMasked: i.sellerIbanMasked,
      kind: i.kind,
    }));

    const resolvedBuyerIbanMasked = buyerIban.trim()
      ? maskBankIban(buyerIban)
      : account?.maskedIban || undefined;

    setSubmitting(true);
    try {
      // 1. Request server-verified payment intent
      const intentRes = await fetch('/api/payments/create-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentMethod,
          customerName: customerName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          items: linePayload,
        }),
      });
      const intentData = await intentRes.json();
      if (!intentRes.ok) {
        throw new Error(intentData.error || 'تعذر تهيئة بوابة الدفع.');
      }

      // 2. Confirm order using ONLY masked card / IBAN summaries (never raw PAN, CVV, or raw IBAN)
      const orderRes = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          city: city.trim(),
          paymentMethod,
          paymentReference: intentData.paymentReference,
          items: linePayload,
          ...(buyerBankName.trim() ? { buyerBankName: buyerBankName.trim() } : {}),
          ...(resolvedBuyerIbanMasked ? { buyerIbanMasked: resolvedBuyerIbanMasked } : {}),
          ...(paymentMethod === 'card'
            ? { cardBrand, cardLast4: extractCardLast4(cardNumber) }
            : {}),
          ...(paymentMethod === 'bank-wire' && wireReference.trim()
            ? { wireReference: wireReference.trim() }
            : {}),
        }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) {
        throw new Error(orderData.error || 'تعذر تأكيد الطلب.');
      }

      setCardNumber('');
      setCardCvv('');
      setCardExpiry('');
      setLastOrder(orderData.order);
      onOrderComplete(orderData.order);
      if (intentData.redirectUrl && typeof intentData.redirectUrl === 'string' && intentData.redirectUrl.startsWith('https://')) {
        window.location.assign(intentData.redirectUrl);
        return;
      }
      setStep('done');
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'تعذر إتمام عملية الدفع حالياً.');
    } finally {
      setSubmitting(false);
    }
  };

  const remainingForFreeShipping = Math.max(0, FREE_INSURED_SHIPPING_THRESHOLD_USD - subtotal);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-start bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-label="سلة المشتريات والدفع"
      onClick={handleClose}
    >
      <aside
        className="flex h-full w-full max-w-lg flex-col border-l border-[#c9a96e]/25 bg-[#0f1116] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <h2 className="font-display text-2xl font-bold text-[#f3efe6]">
            {step === 'bag'
              ? 'سلة المشتريات'
              : step === 'checkout'
                ? 'بيانات الشحن والدفع'
                : 'إيصال تأكيد الطلب'}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="إغلاق السلة"
            className="cursor-pointer rounded-md p-1.5 text-[#9b9588] transition-colors hover:bg-white/10 hover:text-[#f3efe6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="atelier-scroll flex-1 overflow-y-auto px-6 py-5">
          {step === 'done' && lastOrder ? (
            <div className="flex flex-col items-center py-4 text-center">
              <CheckCircle2 className="h-12 w-12 text-[#c9a96e]" />
              <h3 className="mt-3 font-display text-2xl font-bold text-[#f3efe6]">
                تم تأكيد طلبك بنجاح
              </h3>
              <p className="mt-1 font-mono-num text-sm text-[#e4c890]" dir="ltr">
                #{lastOrder.orderNumber} · {lastOrder.paymentReference}
              </p>
              <p className="mt-2 max-w-sm text-xs leading-relaxed text-[#a8a091]">
                تم إرسال تفاصيل الطلب إلى <span dir="ltr">{lastOrder.email}</span>. سيتواصل معك مستشار{' '}
                <span dir="ltr" className="font-serif-latin tracking-wider text-[#e4c890]">
                  DAR AL-TAJ
                </span>{' '}
                لترتيب تسليم الطلب إلى {lastOrder.city}.
              </p>

              <div className="mt-5 w-full space-y-2 rounded-lg border border-white/10 bg-white/[0.025] p-4 text-xs text-right">
                <div className="flex justify-between gap-3">
                  <span className="text-[#9b9588]">الحالة</span>
                  <span className="text-[#e4c890]">{lastOrder.statusLabelAr}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#9b9588]">طريقة الدفع</span>
                  <span className="text-[#f3efe6]">
                    {lastOrder.paymentLabelAr}
                    {lastOrder.cardBrand && lastOrder.cardLast4
                      ? ` (${lastOrder.cardBrand} •••• ${lastOrder.cardLast4})`
                      : ''}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#9b9588]">العميل</span>
                  <span className="text-[#f3efe6]">{lastOrder.customerName}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#9b9588]">الشحن</span>
                  <span className="text-[#f3efe6]" dir="ltr">
                    {lastOrder.shippingUsd === 0 ? 'مجاني' : formatUsdPrice(lastOrder.shippingUsd)}
                  </span>
                </div>
                {lastOrder.gatewayFeeUsd > 0 && (
                  <div className="flex justify-between gap-3">
                    <span className="text-[#9b9588]">رسوم التحصيل عند الاستلام</span>
                    <span className="text-[#f3efe6]" dir="ltr">
                      {formatUsdPrice(lastOrder.gatewayFeeUsd)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-3 border-t border-white/10 pt-2">
                  <span className="font-medium text-[#f3efe6]">الإجمالي المدفوع / المستحق</span>
                  <span dir="ltr" className="font-mono-num text-sm font-semibold text-[#e4c890]">
                    {formatUsdPrice(lastOrder.totalUsd)}
                  </span>
                </div>
                <div className="space-y-1.5 rounded-md border border-white/10 bg-[#0b0c10] p-2.5 text-[11px]">
                  <div className="flex justify-between gap-3 text-emerald-300">
                    <span>صافي مستحق البائع (لحساب البائع)</span>
                    <span dir="ltr" className="font-mono-num font-semibold">
                      {formatUsdPrice(lastOrder.sellerPayoutUsd)}
                    </span>
                  </div>
                  {lastOrder.sellerBankSummary && (
                    <div className="text-[10px] text-[#9b9588]">{lastOrder.sellerBankSummary}</div>
                  )}
                  <div className="flex justify-between gap-3 text-[#e4c890]">
                    <span>
                      عمولة المنصة (<span dir="ltr" className="font-mono-num">{lastOrder.commissionRatePct}%</span> من سعر الساعات)
                    </span>
                    <span dir="ltr" className="font-mono-num font-semibold">
                      {formatUsdPrice(lastOrder.platformFeeUsd)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 text-[10px] text-[#9b9588]">
                    <span>حساب المنصة (للعمولة فقط)</span>
                    <span dir="ltr" className="font-mono-num text-[#c9a96e]">
                      {lastOrder.commissionAccountMasked || bankWireInfo.maskedIban}
                    </span>
                  </div>
                  {(lastOrder.buyerBankName || lastOrder.buyerIbanMasked) && (
                    <div className="flex justify-between gap-2 border-t border-white/8 pt-1 text-[10px] text-[#9b9588]">
                      <span>حساب المشتري المحوِّل</span>
                      <span dir="ltr" className="font-mono-num text-[#d6cdbc]">
                        {[lastOrder.buyerBankName, lastOrder.buyerIbanMasked].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {lastOrder.paymentMode === 'sandbox' ? (
                <div className="mt-3 w-full rounded-md border border-[#c9a96e]/25 bg-[#c9a96e]/8 px-3 py-2 text-[11px] text-[#d6c49e]">
                  تنويه: تمت المعاملة في بيئة الاختبار ولم يتم خصم أي مبلغ حقيقي.
                </div>
              ) : null}

              <div className="mt-5 flex w-full flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex items-center justify-center gap-1.5 rounded-md border border-white/15 px-4 py-2.5 text-xs text-[#d6cdbc] hover:bg-white/5 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>طباعة</span>
                </button>
                {onSendReceiptViaGmail && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClose();
                      onSendReceiptViaGmail(lastOrder);
                    }}
                    className="flex flex-1 items-center justify-center gap-1.5 cursor-pointer rounded-md border border-[#c9a96e]/40 bg-[#c9a96e]/10 px-3 py-2.5 text-xs font-semibold text-[#e6cfa2] hover:bg-[#c9a96e]/20"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    <span>إرسال عبر Gmail</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    onOpenOrders();
                  }}
                  className="flex-1 cursor-pointer rounded-md border border-[#c9a96e]/40 bg-[#c9a96e]/10 py-2.5 text-xs font-semibold text-[#e6cfa2] hover:bg-[#c9a96e]/20"
                >
                  عرض طلباتي
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex-1 cursor-pointer rounded-md bg-[#c9a96e] py-2.5 text-xs font-semibold text-[#111216] hover:bg-[#dfc28b]"
                >
                  متابعة التسوق
                </button>
              </div>
            </div>
          ) : step === 'checkout' ? (
            <form id="checkout-form" onSubmit={handleSubmitOrder} className="space-y-5">
              {/* Customer Shipping Fields */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-[#c9a96e]">بيانات المستلم والشحن</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-[11px] text-[#9b9588]">الاسم الكامل</span>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="الاسم الثلاثي"
                      className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] text-[#9b9588]">رقم الجوال</span>
                    <input
                      type="tel"
                      dir="ltr"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+966 5X XXX XXXX"
                      className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-left text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-[11px] text-[#9b9588]">البريد الإلكتروني</span>
                    <input
                      type="email"
                      dir="ltr"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-left text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] text-[#9b9588]">المدينة والعنوان</span>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="الرياض / دبي / الدوحة..."
                      className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                    />
                  </label>
                </div>
              </div>

              {/* Payment Gateways Selection */}
              <div className="space-y-2.5 border-t border-white/10 pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#c9a96e]">اختر طريقة الدفع</h3>
                  <span className="flex items-center gap-1 text-[10px] text-[#9b9588]">
                    <Lock className="h-3 w-3 text-[#c9a96e]" />
                    <span>{liveGateways[paymentMethod] ? 'اتصال مباشر مشفّر' : 'اتصال مشفّر وآمن'}</span>
                  </span>
                </div>

                <div className="space-y-2">
                  {availableGateways.map((gw) => {
                    const Icon = GATEWAY_ICONS[gw.id];
                    const selected = paymentMethod === gw.id;
                    return (
                      <button
                        key={gw.id}
                        type="button"
                        onClick={() => {
                          setPaymentMethod(gw.id);
                          setFormError('');
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-right transition-colors ${
                          selected
                            ? 'border-[#c9a96e] bg-[#c9a96e]/12 text-[#f3efe6]'
                            : 'border-white/10 bg-white/[0.02] text-[#a69f92] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon className={`h-4 w-4 shrink-0 ${selected ? 'text-[#e4c890]' : 'text-[#8f887b]'}`} />
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-[#f3efe6]">{gw.labelAr}</div>
                            <div className="truncate text-[10px] text-[#9b9588]">{gw.subtitleAr}</div>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 text-[10px] text-[#e4c890] ${
                            /[\u0600-\u06FF]/.test(gw.badgeText) ? 'font-medium' : 'font-mono-num'
                          }`}
                          dir={/[\u0600-\u06FF]/.test(gw.badgeText) ? 'rtl' : 'ltr'}
                        >
                          {gw.badgeText}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Gateway-Specific Interactive Panel */}
                {paymentMethod === 'card' && (
                  <div className="space-y-3 rounded-lg border border-white/10 bg-black/35 p-3.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#c9a96e]">بيانات البطاقة (مشفرة ومقنّعة محلياً)</span>
                      <span dir="ltr" className="font-mono-num text-[#e4c890]">
                        {cardBrand}
                      </span>
                    </div>
                    <label className="block">
                      <span className="mb-1 block text-[10px] text-[#9b9588]">اسم حامل البطاقة</span>
                      <input
                        type="text"
                        dir="ltr"
                        value={cardHolder}
                        onChange={(e) => setCardHolder(e.target.value)}
                        placeholder="AHMED AL-SAUD"
                        className="w-full rounded-md border border-white/15 bg-[#0c0d11] px-3 py-2 text-left text-xs uppercase text-[#f3efe6] placeholder:text-[#5c574f] focus:border-[#c9a96e] focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[10px] text-[#9b9588]">
                        رقم البطاقة (للتجربة: 4242 4242 4242 4242)
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        autoComplete="off"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                        placeholder="4242 4242 4242 4242"
                        className="w-full rounded-md border border-white/15 bg-[#0c0d11] px-3 py-2 text-left font-mono-num text-xs text-[#f3efe6] placeholder:text-[#5c574f] focus:border-[#c9a96e] focus:outline-none"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-[#9b9588]">تاريخ الانتهاء</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          autoComplete="off"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(formatExpiryInput(e.target.value))}
                          placeholder="MM/YY"
                          className="w-full rounded-md border border-white/15 bg-[#0c0d11] px-3 py-2 text-left font-mono-num text-xs text-[#f3efe6] placeholder:text-[#5c574f] focus:border-[#c9a96e] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] text-[#9b9588]">رمز CVV</span>
                        <input
                          type="password"
                          inputMode="numeric"
                          dir="ltr"
                          autoComplete="off"
                          maxLength={4}
                          value={cardCvv}
                          onChange={(e) => setCardCvv(digitsOnly(e.target.value).slice(0, 4))}
                          placeholder="•••"
                          className="w-full rounded-md border border-white/15 bg-[#0c0d11] px-3 py-2 text-left font-mono-num text-xs text-[#f3efe6] placeholder:text-[#5c574f] focus:border-[#c9a96e] focus:outline-none"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {paymentMethod === 'apple-pay' && (
                  <div className="rounded-lg border border-white/10 bg-black/35 p-3.5 text-center text-xs text-[#c6beb0]">
                    <p>سيتم تفويض مبلغ</p>
                    <p dir="ltr" className="my-1 font-mono-num text-lg font-semibold text-[#e4c890]">
                      {formatUsdPrice(breakdown.totalUsd)}
                    </p>
                    <p className="text-[11px] text-[#9b9588]">
                      عبر محاكاة Apple Pay السريعة (وضع الاختبار الآمن).
                    </p>
                  </div>
                )}

                {paymentMethod === 'tabby' && (
                  <div className="space-y-2 rounded-lg border border-white/10 bg-black/35 p-3.5 text-xs">
                    <div className="text-[#c9a96e]">خطة التقسيط (4 دفعات بدون فوائد):</div>
                    <div className="grid grid-cols-4 gap-2 text-center">
                      {['اليوم', 'شهر 2', 'شهر 3', 'شهر 4'].map((label, idx) => (
                        <div key={label} className="rounded border border-white/8 bg-white/[0.02] p-2">
                          <div className="text-[10px] text-[#9b9588]">{label}</div>
                          <div dir="ltr" className="mt-1 font-mono-num text-[11px] text-[#f3efe6]">
                            {idx === 3
                              ? formatUsdPrice(
                                  Math.max(0, breakdown.totalUsd - breakdown.installmentUsd * 3)
                                )
                              : formatUsdPrice(breakdown.installmentUsd)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {paymentMethod === 'bank-wire' && (
                  <div className="space-y-3 rounded-lg border border-white/10 bg-black/35 p-3.5 text-xs">
                    {/* 1. Buyer sending bank account (separated) */}
                    <div className="space-y-2 rounded-md border border-white/10 bg-[#0b0c10] p-3">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[#f3efe6]">
                          1. حساب المشتري المحوِّل (منفصل)
                        </span>
                        {buyerIban.trim() && isValidBankIban(buyerIban) && (
                          <span dir="ltr" className="font-mono-num text-[10px] text-[#9b9588]">
                            {maskBankIban(buyerIban)}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <label className="block">
                          <span className="mb-1 block text-[10px] text-[#9b9588]">بنك المشتري (اختياري)</span>
                          <input
                            type="text"
                            value={buyerBankName}
                            onChange={(e) => setBuyerBankName(e.target.value)}
                            placeholder="الراجحي / الأهلي / الإنماء..."
                            className="w-full rounded-md border border-white/15 bg-[#0f1116] px-2.5 py-1.5 text-xs text-[#f3efe6] placeholder:text-[#5c574f] focus:border-[#c9a96e] focus:outline-none"
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[10px] text-[#9b9588]">آيبان المشتري (اختياري — يُحفظ مموّهاً)</span>
                          <input
                            type="text"
                            dir="ltr"
                            value={buyerIban}
                            onChange={(e) => setBuyerIban(normalizeBankIban(e.target.value))}
                            placeholder="SA0000000000000000000000"
                            className="w-full rounded-md border border-white/15 bg-[#0f1116] px-2.5 py-1.5 text-left font-mono-num text-xs text-[#f3efe6] placeholder:text-[#5c574f] focus:border-[#c9a96e] focus:outline-none"
                          />
                        </label>
                      </div>
                    </div>

                    {/* 2. Seller net proceeds account (separated) */}
                    <div className="space-y-1.5 rounded-md border border-emerald-500/25 bg-emerald-500/6 p-3">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-emerald-300">
                          2. حساب البائع (صافي قيمة الساعة)
                        </span>
                        <span dir="ltr" className="font-mono-num text-xs font-semibold text-emerald-300">
                          {formatUsdPrice(bankSplit.sellerWatchPayoutUsd)}
                        </span>
                      </div>
                      <p className="text-[10px] text-[#b5ad9e]">{bankSplit.sellerAccountsSummary}</p>
                      {bankSplit.itemsBreakdown.length > 1 && (
                        <ul className="space-y-0.5 border-t border-emerald-500/15 pt-1 text-[10px] text-[#9b9588]">
                          {bankSplit.itemsBreakdown.map((ib, idx) => (
                            <li key={idx} className="flex justify-between gap-2">
                              <span className="truncate">{ib.titleAr} ({ib.sellerNameAr})</span>
                              <span dir="ltr" className="font-mono-num text-emerald-300">
                                {formatUsdPrice(ib.sellerNetUsd)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* 3. Platform commission-only bank account (IBAN hidden by default) */}
                    <div className="space-y-2 rounded-md border border-[#c9a96e]/30 bg-[#0b0c10] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#e4c890]">
                          3. حساب المنصة البنكي (للعمولة فقط — {bankSplit.commissionRatePct}%)
                        </span>
                        <span dir="ltr" className="font-mono-num text-xs font-semibold text-[#e4c890]">
                          {formatUsdPrice(bankSplit.platformCommissionUsd)}
                        </span>
                      </div>
                      <p className="text-[10px] text-[#9b9588]">
                        {bankWireInfo.purposeAr || BANK_WIRE_INFO.purposeAr} · رقم الحساب مخفي لحماية الخصوصية.
                      </p>
                      <div className="space-y-1.5 text-[11px]">
                        <div className="flex justify-between gap-2">
                          <span className="text-[#9b9588]">البنك</span>
                          <span dir="ltr" className="text-[#f3efe6]">{bankWireInfo.bankName}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-[#9b9588]">المستفيد</span>
                          <span dir="ltr" className="text-[#f3efe6]">{bankWireInfo.beneficiary}</span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-[#08090c] px-2.5 py-2">
                          <span className="text-[#9b9588]">IBAN</span>
                          <div className="flex items-center gap-2">
                            <span dir="ltr" className="font-mono-num text-[#e4c890]">
                              {ibanVisible && revealedIban ? revealedIban : bankWireInfo.maskedIban}
                            </span>
                            <button
                              type="button"
                              disabled={revealingIban}
                              onClick={() => void handleWireIbanAction('toggle')}
                              aria-label={ibanVisible ? 'إخفاء رقم الآيبان' : 'إظهار رقم الآيبان'}
                              className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-[10px] text-[#d6cdbc] hover:border-[#c9a96e]/50 hover:text-[#f3efe6]"
                            >
                              {ibanVisible ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                              <span>{ibanVisible ? 'إخفاء' : 'إظهار'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={revealingIban}
                              onClick={() => void handleWireIbanAction('copy')}
                              aria-label="نسخ رقم الآيبان"
                              className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#c9a96e]/35 bg-[#c9a96e]/10 px-2 py-0.5 text-[10px] text-[#e4c890] hover:bg-[#c9a96e]/20"
                            >
                              {copiedField === 'iban' ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  <span>تم النسخ</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>نسخ</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#9b9588]">SWIFT</span>
                          <button
                            type="button"
                            onClick={() => copyText(bankWireInfo.swift, 'swift')}
                            className="flex cursor-pointer items-center gap-1.5 font-mono-num text-[#f3efe6] hover:underline"
                            dir="ltr"
                          >
                            <span>{bankWireInfo.swift}</span>
                            {copiedField === 'swift' ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    <label className="block pt-0.5">
                      <span className="mb-1 block text-[10px] text-[#9b9588]">رقم مرجع الحوالة (اختياري)</span>
                      <input
                        type="text"
                        dir="ltr"
                        value={wireReference}
                        onChange={(e) => setWireReference(e.target.value)}
                        placeholder="WT-2026-..."
                        className="w-full rounded-md border border-white/15 bg-[#0c0d11] px-3 py-1.5 text-left font-mono-num text-xs text-[#f3efe6] placeholder:text-[#5c574f] focus:border-[#c9a96e] focus:outline-none"
                      />
                    </label>
                  </div>
                )}

                {paymentMethod === 'cod' && (
                  <div className="flex items-start gap-2 rounded-lg border border-white/10 bg-black/35 p-3 text-[11px] leading-relaxed text-[#b5ad9e]">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#c9a96e]" />
                    <span>
                      يتم التسليم وتحصيل المبلغ مباشرة عند الاستلام. تُضاف رسوم تحصيل ومناولة قدرها{' '}
                      <span dir="ltr" className="font-mono-num text-[#e4c890]">45 $</span>.
                    </span>
                  </div>
                )}
              </div>

              {formError && <p className="text-xs text-[#e07a5f]">{formError}</p>}
            </form>
          ) : items.length === 0 ? (
            <div className="py-16 text-center">
              <p className="font-display text-xl text-[#d6cdbc]">السلة فارغة حالياً</p>
              <p className="mt-2 text-xs text-[#8f887b]">
                تصفح الساعات الجديدة والمستعملة وأضف ساعتك المفضلة إلى السلة.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {remainingForFreeShipping > 0 ? (
                <div className="rounded-md border border-white/10 bg-white/[0.02] px-3 py-2 text-[11px] text-[#b5ad9e]">
                  أضف بقيمة{' '}
                  <span dir="ltr" className="font-mono-num text-[#e4c890]">
                    {formatUsdPrice(remainingForFreeShipping)}
                  </span>{' '}
                  للحصول على شحن مجاني.
                </div>
              ) : (
                <div className="rounded-md border border-[#c9a96e]/30 bg-[#c9a96e]/10 px-3 py-2 text-[11px] text-[#eed8ab]">
                  طلبك مؤهل للشحن المجاني.
                </div>
              )}

              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex gap-3.5 rounded-lg border border-white/10 bg-white/[0.025] p-3"
                >
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-md bg-[#0b0c10]">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.titleAr}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[10px] text-[#c9a96e]">
                        DAR AL-TAJ
                      </div>
                    )}
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-medium text-[#f3efe6]">
                          {item.titleAr}
                        </h3>
                        <p className="truncate text-[11px] text-[#9b9588]">{item.subtitleAr}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        aria-label={`إزالة ${item.titleAr}`}
                        className="cursor-pointer rounded p-1 text-[#8f887b] hover:bg-white/10 hover:text-[#e07a5f]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-2 flex items-center justify-between">
                      <div className="flex items-center gap-2 rounded border border-white/12 px-1.5 py-0.5">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.id, -1)}
                          aria-label="تقليل الكمية"
                          className="cursor-pointer text-[#c9a96e]"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="min-w-[18px] text-center font-mono-num text-xs">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.id, 1)}
                          aria-label="زيادة الكمية"
                          className="cursor-pointer text-[#c9a96e]"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      <span dir="ltr" className="font-mono-num text-sm font-medium text-[#e4c890]">
                        {formatUsdPrice(item.priceUsd * item.quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {items.length > 0 && step !== 'done' && (
          <div className="border-t border-white/10 bg-[#0b0c10] px-6 py-4">
            <div className="mb-3 space-y-1 text-xs">
              <div className="flex justify-between text-[#9b9588]">
                <span>المجموع الفرعي</span>
                <span dir="ltr" className="font-mono-num">{formatUsdPrice(breakdown.subtotalUsd)}</span>
              </div>
              <div className="flex justify-between text-[#9b9588]">
                <span>الشحن</span>
                <span
                  dir={breakdown.shippingUsd === 0 ? 'rtl' : 'ltr'}
                  className={
                    breakdown.shippingUsd === 0
                      ? 'text-[#d6cdbc]'
                      : 'font-mono-num text-[#d6cdbc]'
                  }
                >
                  {breakdown.shippingUsd === 0 ? 'مجاني' : formatUsdPrice(breakdown.shippingUsd)}
                </span>
              </div>
              {step === 'checkout' && breakdown.gatewayFeeUsd > 0 && (
                <div className="flex justify-between text-[#9b9588]">
                  <span>رسوم الدفع عند الاستلام</span>
                  <span dir="ltr" className="font-mono-num">{formatUsdPrice(breakdown.gatewayFeeUsd)}</span>
                </div>
              )}
              <div className="flex items-baseline justify-between border-t border-white/10 pt-2">
                <span className="font-medium text-[#f3efe6]">الإجمالي</span>
                <span dir="ltr" className="font-mono-num text-xl font-semibold text-[#e4c890]">
                  {formatUsdPrice(breakdown.totalUsd)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px] text-[#9b9588]">
                <span>
                  عمولة المنصة (<span dir="ltr" className="font-mono-num">{bankSplit.commissionRatePct}%</span>):{' '}
                  <span dir="ltr" className="font-mono-num text-[#c9a96e]">
                    {formatUsdPrice(bankSplit.platformCommissionUsd)}
                  </span>
                </span>
                <span>
                  لحساب البائع:{' '}
                  <span dir="ltr" className="font-mono-num text-emerald-300">
                    {formatUsdPrice(bankSplit.sellerWatchPayoutUsd)}
                  </span>
                </span>
              </div>
            </div>

            {step === 'bag' ? (
              <button
                type="button"
                onClick={() => setStep('checkout')}
                className="w-full cursor-pointer rounded-md bg-[#c9a96e] py-2.5 text-sm font-semibold text-[#111216] transition-colors hover:bg-[#dfc28b]"
              >
                متابعة إلى الدفع
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setFormError('');
                    setStep('bag');
                  }}
                  className="cursor-pointer rounded-md border border-white/15 px-4 py-2.5 text-xs text-[#d6cdbc] hover:bg-white/5 disabled:opacity-50"
                >
                  رجوع
                </button>
                <button
                  type="submit"
                  form="checkout-form"
                  disabled={submitting}
                  className="flex-1 cursor-pointer rounded-md bg-[#c9a96e] py-2.5 text-sm font-semibold text-[#111216] transition-colors hover:bg-[#dfc28b] disabled:opacity-60"
                >
                  {submitting
                    ? 'جارٍ تنفيذ الطلب...'
                    : paymentMethod === 'apple-pay'
                      ? `الدفع عبر Apple Pay (${formatUsdPrice(breakdown.totalUsd)})`
                      : `تأكيد الدفع (${formatUsdPrice(breakdown.totalUsd)})`}
                </button>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
