import { useEffect, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Landmark,
  ShieldCheck,
  Star,
  Upload,
  X,
} from 'lucide-react';
import { STORE_BRANDS } from '../data/marketplaceCatalog';
import {
  AiAppraisalResult,
  WatchConditionGradeId,
  WatchConditionId,
  WatchListing,
} from '../types/marketplace';
import {
  calculateSellerCommission,
  canAddMoreImages,
  compressImageFileToDataUrl,
  formatUsdPrice,
  getConditionGradeMeta,
  isValidBankIban,
  isValidMobileNumber,
  maskBankIban,
  MAX_LISTING_IMAGES,
  MAX_SINGLE_IMAGE_BYTES,
  normalizeBankIban,
  promoteImageToCover,
  removeImageAtIndex,
  WATCH_CONDITION_GRADES,
} from '../utils/marketplaceLogic';

interface SellWatchViewProps {
  commissionRatePct: number;
  onPublishListing: (listing: WatchListing) => void;
  onGoToStore: () => void;
}

export function SellWatchView({
  commissionRatePct,
  onPublishListing,
  onGoToStore,
}: SellWatchViewProps) {
  const [brand, setBrand] = useState('Rolex');
  const [modelName, setModelName] = useState('');
  const [reference, setReference] = useState('');
  const [year, setYear] = useState(2022);
  const [sizeMm, setSizeMm] = useState(40);
  const [condition, setCondition] = useState<WatchConditionId>('pre-owned');
  const [conditionGrade, setConditionGrade] = useState<WatchConditionGradeId>('excellent');
  const [hasBox, setHasBox] = useState(true);
  const [hasPapers, setHasPapers] = useState(true);
  const [priceUsd, setPriceUsd] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [sellerPhone, setSellerPhone] = useState('');
  const [sellerBankName, setSellerBankName] = useState('');
  const [sellerIban, setSellerIban] = useState('');
  const [description, setDescription] = useState('');
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [isDraggingImages, setIsDraggingImages] = useState(false);

  const selectedGradeMeta = getConditionGradeMeta(conditionGrade, condition);

  const [appraising, setAppraising] = useState(false);
  const [appraisal, setAppraisal] = useState<AiAppraisalResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [publishedTitle, setPublishedTitle] = useState('');

  const processSelectedFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const remaining = canAddMoreImages(imagePreviews.length, MAX_LISTING_IMAGES);
    if (remaining <= 0) {
      setErrorMsg(`وصلت للحد الأقصى (${MAX_LISTING_IMAGES} صور). احذف صورة لإضافة أخرى.`);
      return;
    }

    const validFiles: File[] = [];
    let skippedReason = '';

    for (const file of incoming) {
      if (!file.type.startsWith('image/')) {
        skippedReason = 'تم تجاهل بعض الملفات لأنها ليست صوراً صالحة.';
        continue;
      }
      if (file.size > MAX_SINGLE_IMAGE_BYTES) {
        skippedReason = 'بعض الصور تتجاوز 5 ميجابايت ولم تُضف.';
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) {
      setErrorMsg(skippedReason || 'يرجى اختيار ملفات صور صالحة.');
      return;
    }

    const sliceToProcess = validFiles.slice(0, remaining);
    if (validFiles.length > remaining) {
      skippedReason = `تمت إضافة أول ${remaining} صور فقط (الحد الأقصى ${MAX_LISTING_IMAGES} صور).`;
    }

    setUploadingImages(true);
    setErrorMsg('');
    try {
      const dataUrls = await Promise.all(
        sliceToProcess.map((file) => compressImageFileToDataUrl(file))
      );
      setImagePreviews((prev) => {
        const next = [...prev];
        for (const url of dataUrls) {
          if (next.length < MAX_LISTING_IMAGES && !next.includes(url)) {
            next.push(url);
          }
        }
        return next;
      });
      if (skippedReason) setErrorMsg(skippedReason);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تجهيز بعض الصور.');
    } finally {
      setUploadingImages(false);
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      void processSelectedFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleImageDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDraggingImages(false);
    if (e.dataTransfer.files?.length) {
      void processSelectedFiles(e.dataTransfer.files);
    }
  };

  const handleAppraise = async () => {
    if (!modelName.trim()) {
      setErrorMsg('أدخل اسم الطراز أولاً للحصول على التقييم الذكي.');
      return;
    }
    setErrorMsg('');
    setAppraising(true);
    try {
      const res = await fetch('/api/ai/appraise-watch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand,
          model: modelName.trim(),
          reference: reference.trim(),
          year,
          condition: selectedGradeMeta.shortAr,
          hasBox,
          hasPapers,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر الاتصال بخدمة التقييم.');
      }
      setAppraisal(data.appraisal);
      if (!priceUsd) {
        setPriceUsd(String(data.appraisal.fairUsd));
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إتمام التقييم الذكي.');
    } finally {
      setAppraising(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(priceUsd);
    if (!modelName.trim() || !sellerName.trim() || !numericPrice || numericPrice < 500) {
      setErrorMsg('يرجى تعبئة الطراز واسم البائع وسعر صحيح (500 دولار فأكثر).');
      return;
    }
    if (!isValidMobileNumber(sellerPhone)) {
      setErrorMsg('رقم جوال البائع مطلوب. يرجى إدخال رقم جوال صحيح لتواصل المشترين معك.');
      return;
    }
    const cleanSellerIban = normalizeBankIban(sellerIban);
    if (cleanSellerIban && !isValidBankIban(cleanSellerIban)) {
      setErrorMsg('رقم آيبان البائع المدخل غير صحيح. اتركه فارغاً أو أدخل آيبان صحيحاً (مثال: SA03...).');
      return;
    }
    setErrorMsg('');

    const title = appraisal?.suggestedTitleAr || `${brand} ${modelName.trim()}`;
    const defaultImage = '/src/assets/images/watch_movement_macro_1798221871530.jpg';
    const finalImages = imagePreviews.length > 0 ? imagePreviews : [defaultImage];
    const resolvedMaskedIban = cleanSellerIban ? maskBankIban(cleanSellerIban) : undefined;

    const listing: WatchListing = {
      id: `user-${Date.now()}`,
      brand,
      titleAr: title,
      reference: reference.trim() || 'CUSTOM',
      year,
      condition,
      conditionGrade,
      conditionGradeAr: selectedGradeMeta.shortAr,
      priceUsd: Math.round(numericPrice),
      imageUrl: finalImages[0],
      imageUrls: finalImages,
      hasBox,
      hasPapers,
      caseMaterialAr: 'محدّد من قِبل المالك',
      sizeMm,
      movementAr: 'حركة ميكانيكية فاخرة',
      descriptionAr:
        description.trim() ||
        `ساعة ${brand} ${modelName.trim()} معروضة للبيع المباشر عبر سوق DAR AL-TAJ (${selectedGradeMeta.shortAr}).`,
      sellerNameAr: sellerName.trim(),
      sellerPhone: sellerPhone.trim(),
      sellerBankName: sellerBankName.trim() || undefined,
      sellerBankHolder: sellerName.trim(),
      sellerIbanMasked: resolvedMaskedIban,
      isUserListing: true,
    };

    onPublishListing(listing);
    setPublishedTitle(title);
    setModelName('');
    setReference('');
    setPriceUsd('');
    setDescription('');
    setImagePreviews([]);
    setAppraisal(null);
  };

  return (
    <div className="min-h-screen bg-[#0b0c0f] pt-28 pb-20 md:pt-24">
      <div className="mx-auto max-w-5xl px-4 md:px-8">
        <div className="mb-8 border-b border-white/10 pb-5">
          <h1 className="font-display text-4xl font-bold text-[#f5f0e6]">
            بع ساعتك أو استبدلها
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#a8a091]">
            أعرض ساعتك الفاخرة الجديدة أو المستعملة للبيع الفوري داخل متجر DAR AL-TAJ، مع ميزة التقييم الذكي للسعر السوقي العادل قبل النشر.
          </p>
        </div>

        {publishedTitle && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#c9a96e]/40 bg-[#c9a96e]/10 p-4">
            <div className="flex items-center gap-2.5 text-sm text-[#f3efe6]">
              <CheckCircle2 className="h-5 w-5 text-[#c9a96e]" />
              <span>تم نشر «{publishedTitle}» بنجاح في المتجر.</span>
            </div>
            <button
              type="button"
              onClick={onGoToStore}
              className="cursor-pointer rounded-md bg-[#c9a96e] px-4 py-1.5 text-xs font-semibold text-[#111216] hover:bg-[#dfc28b]"
            >
              عرضها في المتجر
            </button>
          </div>
        )}

        <div className="mb-6 flex items-center gap-3 rounded-xl border border-[#c9a96e]/35 bg-[#c9a96e]/10 px-5 py-4">
          <ShieldCheck className="h-5 w-5 shrink-0 text-[#e4c890]" />
          <div>
            <h2 className="text-sm font-semibold text-[#f3efe6]">
              نشر مباشر وسهل — عمولة المنصة (<span dir="ltr" className="font-mono-num">{commissionRatePct}%</span>) تُحول لحساب المنصة البنكي
            </h2>
            <p className="mt-0.5 text-xs text-[#cbbda0]">
              املأ تفاصيل الساعة ورقم الجوال للتواصل المباشر عبر واتساب أو الدردشة الداخلية مع المشترين.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Form Column */}
          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-xl border border-white/10 bg-[#12141a] p-6 lg:col-span-7"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs text-[#9b9588]">الماركة</span>
                <select
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-sm text-[#f3efe6] focus:border-[#c9a96e] focus:outline-none"
                >
                  {STORE_BRANDS.filter((b) => b !== 'الكل').map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                  <option value="Breitling">Breitling</option>
                  <option value="IWC">IWC</option>
                  <option value="Jaeger-LeCoultre">Jaeger-LeCoultre</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs text-[#9b9588]">اسم الطراز</span>
                <input
                  type="text"
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  placeholder="مثال: Daytona / Nautilus / Datejust"
                  className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-sm text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1.5 block text-xs text-[#9b9588]">الرقم المرجعي</span>
                <input
                  type="text"
                  dir="ltr"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="126500LN"
                  className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-left text-sm text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs text-[#9b9588]">سنة الصنع</span>
                <input
                  type="number"
                  min={1950}
                  max={2027}
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value) || 2022)}
                  className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 font-mono-num text-sm text-[#f3efe6] focus:border-[#c9a96e] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs text-[#9b9588]">المقاس (مم)</span>
                <input
                  type="number"
                  min={28}
                  max={48}
                  value={sizeMm}
                  onChange={(e) => setSizeMm(Number(e.target.value) || 40)}
                  className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 font-mono-num text-sm text-[#f3efe6] focus:border-[#c9a96e] focus:outline-none"
                />
              </label>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs text-[#9b9588]">حالة الساعة</span>
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-medium ${selectedGradeMeta.badgeClass}`}
                >
                  {selectedGradeMeta.shortAr}
                </span>
              </div>
              <div
                className="grid grid-cols-2 gap-2 sm:grid-cols-3"
                role="radiogroup"
                aria-label="حالة الساعة"
              >
                {WATCH_CONDITION_GRADES.map((grade) => {
                  const active = conditionGrade === grade.id;
                  return (
                    <button
                      key={grade.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setConditionGrade(grade.id);
                        setCondition(grade.condition);
                      }}
                      className={`cursor-pointer rounded-lg border px-3 py-2 text-right text-xs font-medium transition-colors ${
                        active
                          ? grade.badgeClass
                          : 'border-white/12 bg-black/35 text-[#b8b0a1] hover:border-white/30 hover:text-[#f3efe6]'
                      }`}
                    >
                      {grade.labelAr}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] text-[#9b9588]">{selectedGradeMeta.hintAr}</p>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#d6cdbc]">
                <input
                  type="checkbox"
                  checked={hasBox}
                  onChange={(e) => setHasBox(e.target.checked)}
                  className="h-4 w-4 accent-[#c9a96e]"
                />
                <span>يتوفر الصندوق الأصلي</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#d6cdbc]">
                <input
                  type="checkbox"
                  checked={hasPapers}
                  onChange={(e) => setHasPapers(e.target.checked)}
                  className="h-4 w-4 accent-[#c9a96e]"
                />
                <span>تتوفر الأوراق الأصلية</span>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1.5 block text-xs text-[#9b9588]">السعر المطلوب (بالدولار)</span>
                <input
                  type="number"
                  dir="ltr"
                  min={500}
                  value={priceUsd}
                  onChange={(e) => setPriceUsd(e.target.value)}
                  placeholder="15000"
                  className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-left font-mono-num text-sm text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs text-[#9b9588]">اسم البائع</span>
                <input
                  type="text"
                  required
                  value={sellerName}
                  onChange={(e) => setSellerName(e.target.value)}
                  placeholder="الاسم أو المعرض"
                  className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-sm text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs text-[#9b9588]">
                  رقم الجوال (واتساب للتواصل) <span className="text-[#e4c890]">*</span>
                </span>
                <input
                  type="tel"
                  required
                  dir="ltr"
                  value={sellerPhone}
                  onChange={(e) => setSellerPhone(e.target.value)}
                  placeholder="+966 50 123 4567"
                  className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-left font-mono-num text-sm text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                />
              </label>
            </div>

            {/* Separated Seller Receiving Bank Account */}
            <div className="space-y-3 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.04] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-emerald-300">
                  <Landmark className="h-4 w-4 text-emerald-400" />
                  <span>حساب البائع البنكي لاستلام ثمن الساعة (منفصل عن حساب المنصة)</span>
                </span>
                <span className="text-[10px] text-[#9b9588]">يُعرض مموّهاً للمشتري</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] text-[#9b9588]">اسم بنك البائع</span>
                  <input
                    type="text"
                    value={sellerBankName}
                    onChange={(e) => setSellerBankName(e.target.value)}
                    placeholder="مصرف الراجحي / البنك الأهلي"
                    className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] text-[#9b9588]">آيبان البائع (اختياري)</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={sellerIban}
                    onChange={(e) => setSellerIban(normalizeBankIban(e.target.value))}
                    placeholder="SA0380000000608010167519"
                    className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-left font-mono-num text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                  />
                </label>
              </div>
            </div>

            {Number(priceUsd) > 0 && (() => {
              const comm = calculateSellerCommission(Number(priceUsd), commissionRatePct);
              const sellerBankPreview = sellerBankName.trim() || 'حساب البائع البنكي';
              return (
                <div className="space-y-2.5 rounded-lg border border-[#c9a96e]/30 bg-[#c9a96e]/8 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9b9588]">
                    <span>حساب قيمة عمولة المنصة حسب سعر الساعة</span>
                    <span dir="ltr" className="font-mono-num text-[#f3efe6]">
                      {formatUsdPrice(comm.grossPriceUsd)} × {comm.commissionRatePct}%
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="rounded-md border border-emerald-500/25 bg-black/35 p-3">
                      <div className="text-[10px] text-emerald-300">
                        1. يُحوَّل لحساب البائع ({sellerBankPreview})
                      </div>
                      <div dir="ltr" className="mt-1 font-mono-num text-base font-semibold text-[#f3efe6]">
                        {formatUsdPrice(comm.sellerPayoutUsd)}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#9b9588]">صافي ثمن الساعة بعد العمولة</div>
                    </div>
                    <div className="rounded-md border border-[#c9a96e]/35 bg-black/35 p-3">
                      <div className="text-[10px] text-[#e4c890]">
                        2. يُحوَّل لحساب المنصة البنكي (للعمولة فقط)
                      </div>
                      <div dir="ltr" className="mt-1 font-mono-num text-base font-semibold text-[#e4c890]">
                        {formatUsdPrice(comm.platformFeeUsd)}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#9b9588]">
                        نسبة <span dir="ltr" className="font-mono-num">{comm.commissionRatePct}%</span> من سعر الساعة
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            <label className="block">
              <span className="mb-1.5 block text-xs text-[#9b9588]">ملاحظات إضافية عن الساعة</span>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="اذكر تاريخ الصيانة أو أي خدوش طفيفة أو إضافات..."
                className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-sm text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
              />
            </label>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                <span className="text-[#9b9588]">
                  صور الساعة (متعدد — حتى {MAX_LISTING_IMAGES} صور)
                </span>
                <div className="flex items-center gap-3">
                  <span className="font-mono-num text-[#c9a96e]">
                    {`${imagePreviews.length} من ${MAX_LISTING_IMAGES}`}
                  </span>
                  {imagePreviews.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setImagePreviews([])}
                      className="cursor-pointer text-[11px] text-[#c7806c] hover:underline"
                    >
                      مسح الكل
                    </button>
                  )}
                </div>
              </div>

              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingImages(true);
                }}
                onDragLeave={() => setIsDraggingImages(false)}
                onDrop={handleImageDrop}
                className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed py-5 text-center text-xs transition-colors ${
                  isDraggingImages
                    ? 'border-[#c9a96e] bg-[#c9a96e]/10 text-[#f3efe6]'
                    : 'border-white/20 bg-white/[0.02] text-[#c6beb0] hover:border-[#c9a96e]/50'
                } ${imagePreviews.length >= MAX_LISTING_IMAGES ? 'opacity-60' : ''}`}
              >
                <Upload className="h-5 w-5 text-[#c9a96e]" />
                <span>
                  {uploadingImages
                    ? 'جارٍ تجهيز الصور وضغطها...'
                    : imagePreviews.length >= MAX_LISTING_IMAGES
                      ? `تم الوصول للحد الأقصى (${MAX_LISTING_IMAGES} صور)`
                      : 'اضغط لاختيار عدة صور أو اسحبها وأفلتها هنا'}
                </span>
                <span className="text-[11px] text-[#8f887b]">
                  يدعم اختيار عدة صور معاً (JPG / PNG / WebP) حتى 5 ميجابايت لكل صورة
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={uploadingImages || imagePreviews.length >= MAX_LISTING_IMAGES}
                  onChange={handleImageChange}
                  className="sr-only"
                />
              </label>

              {imagePreviews.length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {imagePreviews.map((src, idx) => (
                    <div
                      key={`${idx}-${src.slice(0, 24)}`}
                      className={`group relative overflow-hidden rounded-lg border bg-black/40 ${
                        idx === 0 ? 'border-[#c9a96e]' : 'border-white/12'
                      }`}
                    >
                      <div className="aspect-[4/3] w-full overflow-hidden">
                        <img
                          src={src}
                          alt={`صورة الساعة ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => setImagePreviews((prev) => removeImageAtIndex(prev, idx))}
                        aria-label={`حذف الصورة ${idx + 1}`}
                        className="absolute left-1.5 top-1.5 cursor-pointer rounded-full bg-black/75 p-1 text-[#f3efe6] transition-colors hover:bg-rose-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>

                      {idx === 0 ? (
                        <>
                          <span className="absolute right-1.5 top-1.5 flex items-center gap-1 rounded bg-[#c9a96e] px-1.5 py-0.5 text-[10px] font-semibold text-[#111216]">
                            <Star className="h-2.5 w-2.5 fill-current" />
                            الرئيسية
                          </span>
                          <div className="border-t border-[#c9a96e]/30 bg-[#c9a96e]/10 py-1 text-center text-[10px] font-medium text-[#eed8ab]">
                            صورة الغلاف
                          </div>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setImagePreviews((prev) => promoteImageToCover(prev, idx))}
                          className="w-full cursor-pointer border-t border-white/10 bg-[#14171f] py-1 text-[10px] text-[#e4c890] transition-colors hover:bg-[#c9a96e]/15"
                        >
                          تعيين كرئيسية
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {errorMsg && <p className="text-xs text-[#e07a5f]">{errorMsg}</p>}

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="submit"
                className="flex-1 cursor-pointer rounded-md bg-[#c9a96e] px-5 py-2.5 text-sm font-semibold text-[#111216] transition-colors hover:bg-[#dfc28b]"
              >
                عرض الساعة في المتجر
              </button>
              <button
                type="button"
                disabled={appraising}
                onClick={handleAppraise}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-[#c9a96e]/40 bg-[#c9a96e]/10 px-4 py-2.5 text-xs font-semibold text-[#e6cfa2] transition-colors hover:bg-[#c9a96e]/20 disabled:opacity-60"
              >
                <Calculator className="h-4 w-4" />
                <span>{appraising ? 'جارٍ التقييم...' : 'تقييم ذكي للسعر'}</span>
              </button>
            </div>
          </form>

          {/* AI Appraisal Side Column */}
          <aside className="space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-[#c9a96e]/25 bg-[#12141a] p-6">
              <h2 className="font-display text-2xl font-bold text-[#f3efe6]">
                التقييم السوقي الذكي
              </h2>
              <p className="mt-1 text-xs text-[#9b9588]">
                استعن بتقدير ذكي مبني على الماركة وسنة الصنع والحالة وتوفر الصندوق والأوراق.
              </p>

              {appraisal ? (
                <div className="mt-5 space-y-4">
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-white/10 bg-black/35 p-3 text-center">
                    <div>
                      <div className="text-[10px] text-[#9b9588]">الأدنى</div>
                      <div dir="ltr" className="mt-1 font-mono-num text-sm text-[#d6cdbc]">
                        {formatUsdPrice(appraisal.minUsd)}
                      </div>
                    </div>
                    <div className="border-x border-white/10">
                      <div className="text-[10px] text-[#c9a96e]">السعر العادل</div>
                      <div dir="ltr" className="mt-1 font-mono-num text-base font-semibold text-[#e4c890]">
                        {formatUsdPrice(appraisal.fairUsd)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#9b9588]">الأعلى</div>
                      <div dir="ltr" className="mt-1 font-mono-num text-sm text-[#d6cdbc]">
                        {formatUsdPrice(appraisal.maxUsd)}
                      </div>
                    </div>
                  </div>

                  <div className="text-xs">
                    <div className="text-[#9b9588]">الطلب في السوق</div>
                    <div className="mt-0.5 text-[#f3efe6]">{appraisal.demandLevelAr}</div>
                  </div>

                  <p className="text-xs leading-relaxed text-[#c6beb0]">
                    {appraisal.analysisAr}
                  </p>

                  {appraisal.checklistAr.length > 0 && (
                    <div className="border-t border-white/10 pt-3">
                      <div className="mb-2 text-xs text-[#c9a96e]">قائمة التحقق قبل التسليم:</div>
                      <ul className="space-y-1.5 text-xs text-[#b5ad9e]">
                        {appraisal.checklistAr.map((c, idx) => (
                          <li key={idx}>• {c}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setPriceUsd(String(appraisal.fairUsd))}
                    className="w-full cursor-pointer rounded-md border border-[#c9a96e]/40 py-2 text-xs font-medium text-[#e4c890] hover:bg-[#c9a96e]/10"
                  >
                    اعتماد السعر العادل ({formatUsdPrice(appraisal.fairUsd)})
                  </button>
                </div>
              ) : (
                <div className="mt-6 rounded-lg border border-white/8 bg-white/[0.02] p-5 text-xs leading-relaxed text-[#9b9588]">
                  أدخل اسم الطراز والبيانات الأساسية ثم اضغط على «تقييم ذكي للسعر» للحصول على نطاق سعري تقديري وتحليل سوقي قبل نشر ساعتك.
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
