import { useMemo, useState } from 'react';
import {
  Search,
  ShoppingBag,
  ShieldCheck,
  Repeat,
  CreditCard,
  Heart,
  Images,
  MessageCircle,
  MessageSquare,
} from 'lucide-react';
import { STORE_BRANDS } from '../data/marketplaceCatalog';
import {
  AppSectionId,
  WatchConditionGradeId,
  WatchConditionId,
  WatchListing,
} from '../types/marketplace';
import {
  buildWhatsAppInquiryUrl,
  calculateSellerCommission,
  DEFAULT_PLATFORM_COMMISSION_PCT,
  filterAndSortListings,
  formatUsdPrice,
  getConditionGradeMeta,
  getListingContactPhone,
  getListingImages,
  getListingSellerLabel,
  SortOption,
  WATCH_CONDITION_GRADES,
} from '../utils/marketplaceLogic';

interface StoreViewProps {
  listings: WatchListing[];
  commissionRatePct?: number;
  wishlistIds: string[];
  onToggleWishlist: (id: string) => void;
  onSelectListing: (listing: WatchListing) => void;
  onAddToCart: (listing: WatchListing) => void;
  onStartChat: (listing: WatchListing) => void;
  onNavigate: (section: AppSectionId) => void;
}

export function StoreView({
  listings,
  commissionRatePct = DEFAULT_PLATFORM_COMMISSION_PCT,
  wishlistIds,
  onToggleWishlist,
  onSelectListing,
  onAddToCart,
  onStartChat,
  onNavigate,
}: StoreViewProps) {
  const [condition, setCondition] = useState<'all' | WatchConditionId>('all');
  const [conditionGrade, setConditionGrade] = useState<'all' | WatchConditionGradeId>('all');
  const [wishlistOnly, setWishlistOnly] = useState(false);
  const [brand, setBrand] = useState<string>('الكل');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortOption>('featured');

  const visibleListings = useMemo(
    () =>
      filterAndSortListings(listings, {
        condition,
        conditionGrade,
        brand,
        query,
        sort,
        wishlistOnly,
        wishlistIds,
      }),
    [listings, condition, conditionGrade, brand, query, sort, wishlistOnly, wishlistIds]
  );

  return (
    <div className="bg-[#0b0c0f] pt-24 pb-20 md:pt-16">
      {/* Storefront Hero (2-column balanced split) */}
      <section className="mx-auto max-w-7xl px-4 py-10 md:px-8 md:py-14">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-6 lg:pl-6">
            <h1 className="font-display text-4xl font-bold leading-tight text-[#f5f0e6] md:text-5xl [text-wrap:balance]">
              متجر الساعات الفاخرة الجديدة والمستعملة
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#b2aa9c] md:text-base">
              بيع وشراء جميع الماركات السويسرية العالمية مباشرة.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#catalog"
                className="whitespace-nowrap cursor-pointer rounded-md bg-[#c9a96e] px-6 py-3 text-sm font-semibold text-[#111216] transition-colors hover:bg-[#dfc28b]"
              >
                تصفح الساعات
              </a>
              <button
                type="button"
                onClick={() => onNavigate('sell')}
                className="whitespace-nowrap cursor-pointer rounded-md border border-[#c9a96e]/40 bg-transparent px-6 py-3 text-sm font-medium text-[#e6cfa2] transition-colors hover:bg-[#c9a96e]/10"
              >
                بع ساعتك الآن
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[280px] overflow-hidden rounded-xl border border-[#c9a96e]/20 bg-[#12141a]">
              <img
                src="/src/assets/images/watch_datejust_emerald_1798221871422.jpg"
                alt="ساعة فاخرة أوتوماتيكية زمردية"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-[#08090c]/95 via-[#08090c]/60 to-transparent" />
              <div className="absolute bottom-4 right-5 left-5 flex items-end justify-between gap-3 text-xs">
                <div>
                  <div className="font-display text-base font-bold text-[#f5f0e6] sm:text-xl">
                    رولكس · باتيك فيليب · أوديمار بيغيه
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#d5cdc0] sm:text-xs">
                    أوميغا · كارتييه · فاشرون كونستانتين
                  </div>
                </div>
                <span dir="ltr" className="shrink-0 font-serif-latin text-sm tracking-[0.14em] text-[#e4c890]">
                  DAR AL-TAJ
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Full-width quiet value strip below hero split */}
        <div className="mt-10 grid grid-cols-1 gap-6 border-y border-white/10 py-6 sm:grid-cols-3">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#c9a96e]" />
            <div>
              <h2 className="text-sm font-semibold text-[#f3efe6]">حسابات بائعين موثّقة</h2>
              <p className="mt-0.5 text-xs text-[#9b9588]">
                تُحوَّل صافي قيمة الساعة لحساب البائع، وتُحسب عمولة المنصة ({commissionRatePct}%) لحساب دار التاج فقط.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Repeat className="mt-0.5 h-5 w-5 shrink-0 text-[#c9a96e]" />
            <div>
              <h2 className="text-sm font-semibold text-[#f3efe6]">بيع وشراء واستبدال مباشر</h2>
              <p className="mt-0.5 text-xs text-[#9b9588]">
                اعرض ساعتك مع احتساب تلقائي لعمولة المنصة وصافي مستحقات حسابك البنكي قبل النشر.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-[#c9a96e]" />
            <div>
              <h2 className="text-sm font-semibold text-[#f3efe6]">فصل الحساب البنكي للتحويل</h2>
              <p className="mt-0.5 text-xs text-[#9b9588]">
                حساب المنصة البنكي مخصّص لتحصيل العمولة فقط ومنفصل كلياً عن حسابات البائعين والمشترين.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Catalog & Filters */}
      <section id="catalog" className="mx-auto max-w-7xl px-4 md:px-8">
        <div className="mb-6 flex flex-col gap-4 border-b border-white/10 pb-5 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="font-display text-3xl font-bold text-[#f3efe6]">
              {wishlistOnly ? 'المفضلة' : 'المعروض حالياً'}
            </h2>
            <p className="mt-1 text-xs text-[#9b9588]">
              {visibleListings.length === 1
                ? 'ساعة واحدة متاحة للشراء الفوري'
                : visibleListings.length === 2
                  ? 'ساعتان متاحتان للشراء الفوري'
                  : visibleListings.length >= 3 && visibleListings.length <= 10
                    ? `${visibleListings.length} ساعات متاحة للشراء الفوري`
                    : `${visibleListings.length} ساعة متاحة للشراء الفوري`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Condition Segmented Control */}
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-1">
              {[
                { id: 'all' as const, label: 'الكل' },
                { id: 'new' as const, label: 'جديد' },
                { id: 'pre-owned' as const, label: 'مستعمل' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setWishlistOnly(false);
                    setCondition(opt.id);
                    if (opt.id === 'new') setConditionGrade('all');
                  }}
                  className={`whitespace-nowrap shrink-0 cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    !wishlistOnly && condition === opt.id
                      ? 'bg-[#c9a96e] text-[#111216]'
                      : 'text-[#bab2a3] hover:text-[#f3efe6]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setWishlistOnly((v) => !v)}
                className={`flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  wishlistOnly
                    ? 'bg-[#c9a96e] text-[#111216]'
                    : 'text-[#bab2a3] hover:text-[#f3efe6]'
                }`}
              >
                <Heart className={`h-3 w-3 ${wishlistOnly ? 'fill-current' : ''}`} />
                <span>المفضلة ({wishlistIds.length})</span>
              </button>
            </div>

            {/* Search Input */}
            <label className="relative flex items-center">
              <Search className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-[#8f887b]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث بالاسم أو الرقم المرجعي..."
                className="w-56 rounded-md border border-white/12 bg-black/35 py-1.5 pr-9 pl-3 text-xs text-[#f3efe6] placeholder:text-[#787266] focus:border-[#c9a96e] focus:outline-none"
              />
            </label>

            {/* Condition Grade Select */}
            <select
              value={conditionGrade}
              onChange={(e) => {
                const next = e.target.value as 'all' | WatchConditionGradeId;
                setConditionGrade(next);
                if (next === 'new') {
                  setCondition('all');
                }
              }}
              aria-label="تصفية حسب درجة الحالة"
              className="rounded-md border border-white/12 bg-[#14161c] px-3 py-1.5 text-xs text-[#e3d9c6] focus:border-[#c9a96e] focus:outline-none"
            >
              <option value="all">كل درجات الحالة</option>
              {WATCH_CONDITION_GRADES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.labelAr}
                </option>
              ))}
            </select>

            {/* Sort Select */}
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortOption)}
              aria-label="ترتيب النتائج"
              className="rounded-md border border-white/12 bg-[#14161c] px-3 py-1.5 text-xs text-[#e3d9c6] focus:border-[#c9a96e] focus:outline-none"
            >
              <option value="featured">الأكثر تميزاً</option>
              <option value="price-asc">السعر: من الأقل</option>
              <option value="price-desc">السعر: من الأعلى</option>
              <option value="year-desc">الأحدث سنةً</option>
            </select>
          </div>
        </div>

        {/* Brand filter strip */}
        <div className="mb-8 flex items-center gap-2 overflow-x-auto pb-1 atelier-scroll">
          {STORE_BRANDS.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBrand(b)}
              className={`whitespace-nowrap shrink-0 cursor-pointer rounded-md border px-3.5 py-1.5 text-xs transition-colors ${
                brand === b
                  ? 'border-[#c9a96e] bg-[#c9a96e]/16 text-[#f5ecd9]'
                  : 'border-white/10 bg-transparent text-[#a69f92] hover:border-[#c9a96e]/40 hover:text-[#f3efe6]'
              }`}
            >
              {b}
            </button>
          ))}
        </div>

        {/* Product Grid */}
        {visibleListings.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.02] py-16 text-center">
            <p className="font-display text-2xl text-[#d6cdbc]">
              {wishlistOnly ? 'قائمة المفضلة فارغة حالياً' : 'لا توجد نتائج مطابقة'}
            </p>
            <p className="mt-2 text-xs text-[#9b9588]">
              {wishlistOnly
                ? 'اضغط على أيقونة القلب لحفظ الساعات التي تعجبك والعودة إليها لاحقاً.'
                : 'جرّب تعديل الفلاتر أو البحث لعرض الساعات المتاحة.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setCondition('all');
                setConditionGrade('all');
                setBrand('الكل');
                setQuery('');
                setWishlistOnly(false);
              }}
              className="mt-4 cursor-pointer rounded-md border border-[#c9a96e]/50 px-4 py-2 text-xs text-[#e4c890] hover:bg-[#c9a96e]/10"
            >
              عرض جميع الساعات
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {visibleListings.map((item) => {
              const isFav = wishlistIds.includes(item.id);
              const gradeMeta = getConditionGradeMeta(item.conditionGrade, item.condition);
              const photos = getListingImages(item);
              const contactPhone = getListingContactPhone(item);
              const sellerLabel = getListingSellerLabel(item);
              const comm = calculateSellerCommission(item.priceUsd, commissionRatePct);
              return (
                <article
                  key={item.id}
                  className="group flex h-full flex-col overflow-hidden rounded-lg border border-white/10 bg-[#13151b] transition-transform duration-200 hover:-translate-y-0.5 hover:border-[#c9a96e]/35"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0c0d11]">
                    <button
                      type="button"
                      onClick={() => onSelectListing(item)}
                      className="block h-full w-full cursor-pointer text-right focus-visible:outline-none"
                    >
                      {photos[0] ? (
                        <img
                          src={photos[0]}
                          alt={item.titleAr}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#1d2029] to-[#0d0f14]">
                          <span className="font-serif-latin text-2xl tracking-[0.12em] text-[#d8c49b]">
                            {item.brand}
                          </span>
                        </div>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleWishlist(item.id)}
                      aria-label={isFav ? `إزالة ${item.titleAr} من المفضلة` : `إضافة ${item.titleAr} للمفضلة`}
                      className="absolute left-3 top-3 cursor-pointer rounded-full bg-black/65 p-2 text-[#e4c890] transition-colors hover:bg-black/85"
                    >
                      <Heart className={`h-4 w-4 ${isFav ? 'fill-[#e4c890]' : ''}`} />
                    </button>

                    {photos.length > 1 && (
                      <span
                        dir="ltr"
                        className="absolute right-3 bottom-3 flex items-center gap-1 rounded bg-black/75 px-2 py-0.5 font-mono-num text-[10px] text-[#f3efe6]"
                      >
                        <Images className="h-3 w-3 text-[#c9a96e]" />
                        {photos.length}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#9b9588]">
                        <span>{item.brand}</span>
                        <span aria-hidden="true" className="text-[#c9a96e]">·</span>
                        <span className={`rounded border px-1.5 py-0 text-[10px] ${gradeMeta.badgeClass}`}>
                          {item.condition === 'new' ? 'جديد' : gradeMeta.labelAr}
                        </span>
                        <span aria-hidden="true" className="text-[#c9a96e]">·</span>
                        <span className="tabular-nums">{item.year}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectListing(item)}
                        className="mt-1.5 block cursor-pointer text-right font-display text-xl font-bold text-[#f3efe6] hover:text-[#e4c890]"
                      >
                        {item.titleAr}
                      </button>

                      <p className="mt-1 text-xs text-[#9b9588]">
                        {item.sizeMm} مم · {item.hasPapers ? 'بالأوراق الأصلية' : 'بدون أوراق'}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[#a8a091]">
                        <span className="truncate">
                          {sellerLabel}
                          {item.sellerBankName ? ` · ${item.sellerBankName}` : ''}
                        </span>
                        <span dir="ltr" className="shrink-0 font-mono-num text-[#c9a96e]">
                          {contactPhone}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3.5 space-y-2 border-t border-white/8 pt-3">
                      <div className="flex items-center justify-between gap-2">
                        <span dir="ltr" className="font-mono-num text-base font-semibold text-[#e4c890]">
                          {formatUsdPrice(item.priceUsd)}
                        </span>
                        <span dir="ltr" className="font-mono-num text-[11px] text-[#8f887b]">
                          Ref. {item.reference}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#9b9588]">
                        <span>
                          عمولة المنصة (<span dir="ltr" className="font-mono-num">{comm.commissionRatePct}%</span>):{' '}
                          <span dir="ltr" className="font-mono-num text-[#c9a96e]">
                            {formatUsdPrice(comm.platformFeeUsd)}
                          </span>
                        </span>
                        <span>
                          للبائع:{' '}
                          <span dir="ltr" className="font-mono-num text-[#d6cdbc]">
                            {formatUsdPrice(comm.sellerPayoutUsd)}
                          </span>
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => onStartChat(item)}
                          aria-label={`دردشة مباشرة حول ${item.titleAr}`}
                          className="flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md border border-white/15 bg-white/[0.03] px-2 py-1.5 text-[11px] font-medium text-[#f3efe6] transition-colors hover:border-[#c9a96e]/50 hover:text-[#eed8ab]"
                        >
                          <MessageSquare className="h-3.5 w-3.5 text-[#c9a96e]" />
                          <span>دردشة</span>
                        </button>
                        <a
                          href={buildWhatsAppInquiryUrl(contactPhone, item.titleAr, item.reference)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`تواصل واتساب مع صاحب ساعة ${item.titleAr} على ${contactPhone}`}
                          className="flex items-center justify-center gap-1 whitespace-nowrap rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-1.5 text-[11px] font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>واتساب</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => onAddToCart(item)}
                          className="flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer rounded-md border border-[#c9a96e]/40 bg-[#c9a96e]/10 px-2 py-1.5 text-[11px] font-medium text-[#eed8ab] transition-colors hover:bg-[#c9a96e] hover:text-[#111216]"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" />
                          <span>أضف للسلة</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
