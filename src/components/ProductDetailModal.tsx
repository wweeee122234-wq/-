import { useEffect, useState } from 'react';
import {
  X,
  ShoppingBag,
  Trash2,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Phone,
  MessageCircle,
  MessageSquare,
  Send,
  Copy,
  Check,
  Landmark,
} from 'lucide-react';
import { UserAccount, WatchListing } from '../types/marketplace';
import {
  buildTelHref,
  buildWhatsAppInquiryUrl,
  calculateSellerCommission,
  DEFAULT_PLATFORM_COMMISSION_PCT,
  formatSellerBankLabel,
  formatUsdPrice,
  getConditionGradeMeta,
  getListingContactPhone,
  getListingImages,
  getListingSellerLabel,
  isValidMobileNumber,
} from '../utils/marketplaceLogic';

interface ProductDetailModalProps {
  listing: WatchListing | null;
  account: UserAccount | null;
  commissionRatePct?: number;
  activeThreadCount?: number;
  onClose: () => void;
  onAddToCart: (listing: WatchListing) => void;
  onDeleteUserListing?: (id: string) => void;
  onSendMessage: (
    listing: WatchListing,
    payload: { buyerName: string; buyerPhone: string; body: string }
  ) => string;
  onOpenMessages: (threadId?: string) => void;
  onStartChat: (listing: WatchListing) => void;
}

export function ProductDetailModal({
  listing,
  account,
  commissionRatePct = DEFAULT_PLATFORM_COMMISSION_PCT,
  activeThreadCount = 0,
  onClose,
  onAddToCart,
  onDeleteUserListing,
  onSendMessage,
  onOpenMessages,
  onStartChat,
}: ProductDetailModalProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [composerOpen, setComposerOpen] = useState(false);
  const [buyerName, setBuyerName] = useState(account?.fullName ?? '');
  const [buyerPhone, setBuyerPhone] = useState(account?.phone ?? '');
  const [msgText, setMsgText] = useState('');
  const [msgError, setMsgError] = useState('');
  const [sentThreadId, setSentThreadId] = useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);

  useEffect(() => {
    setActiveIdx(0);
    setComposerOpen(false);
    setMsgText('');
    setMsgError('');
    setSentThreadId(null);
    setCopiedPhone(false);
    setBuyerName(account?.fullName ?? '');
    setBuyerPhone(account?.phone ?? '');
  }, [listing?.id, account?.fullName, account?.phone]);

  const images = listing ? getListingImages(listing) : [];
  const safeIdx = images.length > 0 ? Math.min(activeIdx, images.length - 1) : 0;

  useEffect(() => {
    if (!listing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (images.length <= 1) return;
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        setActiveIdx((prev) => (prev + 1) % images.length);
      } else if (e.key === 'ArrowRight') {
        setActiveIdx((prev) => (prev - 1 + images.length) % images.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [listing, images.length, onClose]);

  if (!listing) return null;

  const gradeMeta = getConditionGradeMeta(listing.conditionGrade, listing.condition);
  const currentImg = images[safeIdx];
  const sellerLabel = getListingSellerLabel(listing);
  const contactPhone = getListingContactPhone(listing);
  const commissionSplit = calculateSellerCommission(listing.priceUsd, commissionRatePct);
  const sellerBankLabel = formatSellerBankLabel(
    sellerLabel,
    listing.sellerBankName,
    listing.sellerIbanMasked
  );

  const handlePrev = () => {
    if (images.length <= 1) return;
    setActiveIdx((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleNext = () => {
    if (images.length <= 1) return;
    setActiveIdx((prev) => (prev + 1) % images.length);
  };

  const handleMessageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = buyerName.trim();
    const cleanPhone = buyerPhone.trim();
    const cleanBody = msgText.trim();
    if (cleanName.length < 2) {
      setMsgError('يرجى إدخال اسمك للتواصل مع البائع.');
      return;
    }
    if (!isValidMobileNumber(cleanPhone)) {
      setMsgError('رقم الجوال مطلوب. أدخل رقم جوال صحيح ليتمكن البائع من الرد عليك.');
      return;
    }
    if (cleanBody.length < 3) {
      setMsgError('اكتب رسالتك للبائع (3 أحرف على الأقل).');
      return;
    }
    setMsgError('');
    const threadId = onSendMessage(listing, {
      buyerName: cleanName,
      buyerPhone: cleanPhone,
      body: cleanBody,
    });
    setMsgText('');
    setSentThreadId(threadId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-modal-title"
      onClick={onClose}
    >
      <div
        className="atelier-scroll relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-[#c9a96e]/30 bg-[#111318] p-6 shadow-2xl md:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق تفاصيل الساعة"
          className="absolute left-4 top-4 cursor-pointer rounded-md p-2 text-[#9b9588] transition-colors hover:bg-white/10 hover:text-[#f3efe6]"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:items-start">
          {/* Media gallery column */}
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-lg border border-white/10 bg-[#0c0d11]">
              <div className="aspect-[4/3] w-full overflow-hidden">
                {currentImg ? (
                  <img
                    src={currentImg}
                    alt={`${listing.titleAr} — صورة ${safeIdx + 1}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#1d2028] to-[#0f1116] p-6 text-center">
                    <span className="font-serif-latin text-2xl tracking-[0.12em] text-[#d8c49b]">
                      {listing.brand}
                    </span>
                  </div>
                )}
              </div>

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="الصورة السابقة"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-full bg-black/70 p-1.5 text-[#f3efe6] transition-colors hover:bg-[#c9a96e] hover:text-[#111216]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="الصورة التالية"
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-full bg-black/70 p-1.5 text-[#f3efe6] transition-colors hover:bg-[#c9a96e] hover:text-[#111216]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span
                    dir="ltr"
                    className="absolute bottom-2.5 left-2.5 rounded bg-black/75 px-2 py-0.5 font-mono-num text-[11px] text-[#f3efe6]"
                  >
                    {safeIdx + 1} / {images.length}
                  </span>
                </>
              )}
            </div>

            {images.length > 1 && (
              <div className="atelier-scroll flex gap-2 overflow-x-auto pb-1">
                {images.map((url, idx) => (
                  <button
                    key={`${idx}-${url.slice(0, 24)}`}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    aria-label={`عرض الصورة ${idx + 1}`}
                    className={`h-14 w-18 shrink-0 cursor-pointer overflow-hidden rounded-md border transition-colors ${
                      idx === safeIdx
                        ? 'border-[#c9a96e] opacity-100'
                        : 'border-white/15 opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={url}
                      alt={`${listing.titleAr} مصغرة ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Direct Seller Contact Module */}
            <div className="rounded-lg border border-white/10 bg-[#0d0f14] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="text-[#9b9588]">صاحب الساعة: </span>
                  <span className="font-semibold text-[#f3efe6]">{sellerLabel}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span dir="ltr" className="font-mono-num text-[#e4c890]">
                    {contactPhone}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(contactPhone).then(() => {
                        setCopiedPhone(true);
                        window.setTimeout(() => setCopiedPhone(false), 1800);
                      });
                    }}
                    aria-label="نسخ رقم الجوال"
                    className="flex cursor-pointer items-center gap-1 rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-[#c6beb0] hover:border-[#c9a96e]/50 hover:text-[#f3efe6]"
                  >
                    {copiedPhone ? (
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

              <div className="mt-3 grid grid-cols-3 gap-2">
                <a
                  href={buildTelHref(contactPhone)}
                  className="flex items-center justify-center gap-1.5 rounded-md border border-white/15 bg-white/[0.03] px-2.5 py-2 text-xs font-medium text-[#f3efe6] transition-colors hover:border-[#c9a96e]/50"
                >
                  <Phone className="h-3.5 w-3.5 text-[#c9a96e]" />
                  <span>اتصال</span>
                </a>
                <a
                  href={buildWhatsAppInquiryUrl(contactPhone, listing.titleAr, listing.reference)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>واتساب</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onStartChat(listing);
                  }}
                  className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[#c9a96e]/40 bg-[#c9a96e]/10 px-2.5 py-2 text-xs font-medium text-[#eed8ab] transition-colors hover:bg-[#c9a96e]/20"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>
                    دردشة{activeThreadCount > 0 ? ` (${activeThreadCount})` : ''}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setComposerOpen((v) => !v);
                  setSentThreadId(null);
                }}
                className="mt-2 w-full cursor-pointer text-center text-[11px] text-[#9b9588] transition-colors hover:text-[#e4c890]"
              >
                {composerOpen ? 'إخفاء نموذج الرسالة السريعة' : 'أو أرسل رسالة سريعة من هنا'}
              </button>

              {sentThreadId && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
                  <span>تم إرسال رسالتك إلى البائع بنجاح.</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenMessages(sentThreadId);
                    }}
                    className="cursor-pointer font-semibold text-[#eed8ab] hover:underline"
                  >
                    فتح المحادثة
                  </button>
                </div>
              )}

              {composerOpen && !sentThreadId && (
                <form onSubmit={handleMessageSubmit} className="mt-3 space-y-2.5 border-t border-white/10 pt-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      placeholder="اسمك الكامل"
                      className="w-full rounded-md border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                    />
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={buyerPhone}
                      onChange={(e) => setBuyerPhone(e.target.value)}
                      placeholder="رقم الجوال (مطلوب)"
                      className="w-full rounded-md border border-white/15 bg-black/40 px-2.5 py-1.5 text-left font-mono-num text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                    />
                  </div>
                  <textarea
                    rows={2}
                    required
                    value={msgText}
                    onChange={(e) => setMsgText(e.target.value)}
                    placeholder={`مرحباً، هل ساعة «${listing.titleAr}» لا تزال متاحة؟`}
                    className="w-full rounded-md border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                  />
                  {msgError && <p className="text-[11px] text-[#e07a5f]">{msgError}</p>}
                  <button
                    type="submit"
                    className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#c9a96e] py-2 text-xs font-semibold text-[#111216] transition-colors hover:bg-[#dfc28b]"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>إرسال رسالة للبائع</span>
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Contiguous Purchase Module */}
          <div className="flex flex-col justify-between space-y-5">
            <div>
              <div className="text-xs text-[#c9a96e]">
                <span>{listing.brand}</span>
                <span aria-hidden="true" className="mx-1.5 text-[#7c7568]">·</span>
                <span dir="ltr" className="font-mono-num">Ref. {listing.reference}</span>
                <span aria-hidden="true" className="mx-1.5 text-[#7c7568]">·</span>
                <span className="tabular-nums">{listing.year}</span>
              </div>

              <h2 id="pdp-modal-title" className="mt-2 font-display text-3xl font-bold text-[#f3efe6]">
                {listing.titleAr}
              </h2>

              <div className="mt-3 flex flex-wrap items-center gap-3">
                <span dir="ltr" className="font-mono-num text-2xl font-semibold text-[#e4c890]">
                  {formatUsdPrice(listing.priceUsd)}
                </span>
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-medium ${gradeMeta.badgeClass}`}
                >
                  {listing.conditionGradeAr || gradeMeta.shortAr}
                </span>
              </div>

              <div className="mt-3.5 rounded-lg border border-[#c9a96e]/25 bg-[#0c0e13] p-3 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[#e4c890]">
                  <Landmark className="h-3.5 w-3.5 text-[#c9a96e]" />
                  <span>تفصيل حساب عمولة المنصة وفصل الحسابات البنكية</span>
                </div>
                <div className="mt-2 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9b9588]">سعر الساعة</span>
                    <span dir="ltr" className="font-mono-num text-[#f3efe6]">
                      {formatUsdPrice(commissionSplit.grossPriceUsd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#9b9588]">
                      عمولة المنصة (<span dir="ltr" className="font-mono-num">{commissionSplit.commissionRatePct}%</span> لحساب دار التاج فقط)
                    </span>
                    <span dir="ltr" className="font-mono-num font-semibold text-[#e4c890]">
                      {formatUsdPrice(commissionSplit.platformFeeUsd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1.5">
                    <span className="text-emerald-300">صافي لحساب البائع: {sellerBankLabel}</span>
                    <span dir="ltr" className="font-mono-num font-semibold text-emerald-300">
                      {formatUsdPrice(commissionSplit.sellerPayoutUsd)}
                    </span>
                  </div>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-[#8f887b]">
                  الحساب البنكي للمنصة مخصّص لتحصيل عمولة المنصة فقط ومنفصل عن حسابات البائعين والمشترين.
                </p>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-[#c9c1b3]">
                {listing.descriptionAr}
              </p>

              <dl className="mt-5 space-y-2 border-t border-white/10 pt-4 text-xs">
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9b9588]">درجة الحالة</dt>
                  <dd className="text-[#f3efe6]">{gradeMeta.shortAr}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9b9588]">خامة الهيكل</dt>
                  <dd className="text-[#f3efe6] text-left">{listing.caseMaterialAr}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9b9588]">المقاس</dt>
                  <dd className="tabular-nums text-[#f3efe6]">{listing.sizeMm} مم</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9b9588]">الحركة</dt>
                  <dd className="text-[#f3efe6] text-left">{listing.movementAr}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9b9588]">الملحقات</dt>
                  <dd className="flex items-center gap-1.5 text-[#f3efe6]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#c9a96e]" />
                    <span>
                      {listing.hasBox ? 'الصندوق الأصلي' : 'بدون صندوق'} ·{' '}
                      {listing.hasPapers ? 'الأوراق والبطاقة' : 'بدون أوراق'}
                    </span>
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9b9588]">البائع</dt>
                  <dd className="text-[#e4c890]">{sellerLabel}</dd>
                </div>
              </dl>
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  onAddToCart(listing);
                  onClose();
                }}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-[#c9a96e] px-5 py-3 text-sm font-semibold text-[#111216] transition-colors hover:bg-[#dfc28b]"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>أضف إلى السلة</span>
              </button>

              {listing.isUserListing && onDeleteUserListing && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteUserListing(listing.id);
                    onClose();
                  }}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-white/10 py-2 text-xs text-[#c7806c] transition-colors hover:bg-white/5"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>حذف هذا العرض من المتجر</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
