import { useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  FileSignature,
  LogOut,
  Printer,
  CheckCircle2,
  AlertCircle,
  Edit3,
  Lock,
} from 'lucide-react';
import { IdentityDocType, PledgeRecord, UserAccount } from '../types/marketplace';
import {
  buildCommissionPledgeText,
  getIdentityDocLabelAr,
  IDENTITY_DOC_OPTIONS,
  isValidEmail,
  isValidMobileNumber,
  maskIdNumber,
  sanitizeIdentityInput,
  validateIdentityNumber,
} from '../utils/marketplaceLogic';

interface AccountModalProps {
  open: boolean;
  account: UserAccount | null;
  commissionRatePct: number;
  onClose: () => void;
  onSaveAccount: (account: UserAccount, pledge?: PledgeRecord) => void;
  onSignOut: () => void;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#4285F4"
        d="M21.1 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.2 1.2-.9 2.3-1.9 3l3 2.3c1.6-1.5 2.5-4 2.5-7.6z"
      />
      <path
        fill="#FBBC05"
        d="M6 14.3a5.8 5.8 0 0 1 0-4.6L2.9 7.3a9.5 9.5 0 0 0 0 9.4L6 14.3z"
      />
      <path
        fill="#34A853"
        d="M12 21.5c2.6 0 4.8-.9 6.4-2.4l-3-2.3c-.9.6-2 1-3.4 1-2.6 0-4.9-1.8-5.7-4.2L3.1 16c1.6 3.3 5 5.5 8.9 5.5z"
      />
    </svg>
  );
}

export function AccountModal({
  open,
  account,
  commissionRatePct,
  onClose,
  onSaveAccount,
  onSignOut,
}: AccountModalProps) {
  const [editing, setEditing] = useState(!account);
  const [fullName, setFullName] = useState(account?.fullName ?? '');
  const [email, setEmail] = useState(account?.email ?? '');
  const [phone, setPhone] = useState(account?.phone ?? '');
  const [city, setCity] = useState(account?.city ?? '');
  const [idType, setIdType] = useState<IdentityDocType>(account?.idType ?? 'saudi-national');
  const [idNumber, setIdNumber] = useState(account?.idNumber ?? '');
  const [pledgeAccepted, setPledgeAccepted] = useState(Boolean(account?.pledgeAccepted));
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (open) {
      setErrorMsg('');
      setEditing(!account);
      setFullName(account?.fullName ?? '');
      setEmail(account?.email ?? '');
      setPhone(account?.phone ?? '');
      setCity(account?.city ?? '');
      setIdType(account?.idType ?? 'saudi-national');
      setIdNumber(account?.idNumber ?? '');
      setPledgeAccepted(Boolean(account?.pledgeAccepted));
    }
  }, [open, account]);

  if (!open) return null;

  const selectedDocMeta =
    IDENTITY_DOC_OPTIONS.find((opt) => opt.id === idType) ?? IDENTITY_DOC_OPTIONS[0];
  const maskedPreview = idNumber.trim() ? maskIdNumber(idNumber) : '••••••••';
  const pledgeText = buildCommissionPledgeText({
    fullName: fullName.trim() || 'صاحب الحساب',
    maskedId: maskedPreview,
    commissionRatePct,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();
    const cleanId = sanitizeIdentityInput(idNumber);

    if (cleanName.length < 3) {
      setErrorMsg('يرجى إدخال الاسم الكامل (3 أحرف على الأقل كما في الهوية).');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      setErrorMsg('يرجى إدخال بريد إلكتروني صحيح لحساب Google.');
      return;
    }
    if (!isValidMobileNumber(cleanPhone)) {
      setErrorMsg('رقم الجوال مطلوب للتواصل. يرجى إدخال رقم جوال صحيح (مثال: +966 50 123 4567 أو 05XXXXXXXX).');
      return;
    }
    if (!validateIdentityNumber(idType, cleanId)) {
      setErrorMsg(`رقم الهوية غير مطابق لصيغة ${selectedDocMeta.labelAr} (${selectedDocMeta.hintAr}).`);
      return;
    }
    if (!pledgeAccepted) {
      setErrorMsg(`يجب الموافقة على التعهد بدفع عمولة المنصة (${commissionRatePct}%) لإتمام التوثيق.`);
      return;
    }

    const maskedId = maskIdNumber(cleanId);
    setSubmitting(true);

    try {
      // Send ONLY masked ID to server (never raw full ID number)
      const res = await fetch('/api/pledges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          idType,
          maskedId,
          accepted: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر توثيق التعهد حالياً.');
      }

      const pledge: PledgeRecord = data.pledge;
      const savedAccount: UserAccount = {
        id: account?.id ?? `usr_${Date.now()}`,
        provider: 'google-local',
        fullName: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        city: city.trim() || undefined,
        idType,
        idNumber: cleanId,
        maskedId,
        pledgeAccepted: true,
        pledgeNumber: pledge.pledgeNumber,
        pledgeSignedAt: pledge.signedAt,
        pledgeCommissionRatePct: pledge.commissionRatePct,
        createdAt: account?.createdAt ?? pledge.signedAt,
      };

      onSaveAccount(savedAccount, pledge);
      setEditing(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ الحساب وتوثيق التعهد.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="حساب Google وتوثيق الهوية والتعهد"
      onClick={onClose}
    >
      <div
        className="atelier-scroll max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#c9a96e]/30 bg-[#111318] p-5 shadow-2xl md:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3">
          <div className="min-w-0">
            <div className="text-right">
              <span
                className="inline-block font-serif-latin text-xs tracking-[0.16em] text-[#c9a96e]"
                dir="ltr"
              >
                DAR AL-TAJ · VERIFIED ACCOUNT
              </span>
            </div>
            <h2 className="mt-1 font-display text-3xl font-bold text-[#f3efe6]">
              {account && !editing ? 'الحساب الموثّق والتعهد' : 'تسجيل حساب Google وتوثيق الهوية'}
            </h2>
            <p className="mt-1 text-xs text-[#9b9588]">
              سجّل بحساب Google وأضف رقم الهوية ووقّع التعهد بدفع عمولة المنصة لتتمكن من بيع ساعاتك بكل موثوقية.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الحساب"
            className="shrink-0 cursor-pointer rounded-md p-2 text-[#9b9588] transition-colors hover:bg-white/10 hover:text-[#f3efe6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Honest preview mode notice */}
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#c9a96e]/25 bg-[#c9a96e]/8 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#dfd0ae]">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#c9a96e]" />
          <span>
            وضع الخصوصية المحلي: يُحفظ رقم الهوية الكامل على جهازك فقط ولا يُرسل كاملاً للخادم — يُوثَّق الرقم بصيغة مموّهة في سجل التعهدات. (تسجيل Google يعمل في وضع المعاينة المحلي بعد رفض ربط السحابة).
          </span>
        </div>

        {account && !editing ? (
          <div className="mt-5 space-y-5">
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#c9a96e]/40 bg-[#c9a96e]/15 font-display text-lg font-bold text-[#e4c890]">
                    {account.fullName.charAt(0)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#f3efe6]">{account.fullName}</span>
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                        <ShieldCheck className="h-3 w-3" />
                        <span>بائع موثّق</span>
                      </span>
                    </div>
                    <div dir="ltr" className="mt-0.5 flex items-center gap-1.5 text-right text-xs text-[#b5ad9e]">
                      <GoogleMark />
                      <span>{account.email}</span>
                    </div>
                  </div>
                </div>
                {account.pledgeNumber && (
                  <div className="text-left">
                    <div className="text-[10px] text-[#9b9588]">رقم التعهد</div>
                    <div dir="ltr" className="font-mono-num text-sm font-semibold text-[#e4c890]">
                      #{account.pledgeNumber}
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-4 text-xs sm:grid-cols-4">
                <div>
                  <div className="text-[10px] text-[#9b9588]">رقم الجوال</div>
                  <div dir="ltr" className="mt-0.5 text-right font-mono-num text-[#f3efe6]">
                    {account.phone || 'غير مسجّل'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#9b9588]">نوع الوثيقة</div>
                  <div className="mt-0.5 text-[#f3efe6]">{getIdentityDocLabelAr(account.idType)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#9b9588]">رقم الهوية (مموّه)</div>
                  <div dir="ltr" className="mt-0.5 text-right font-mono-num text-[#f3efe6]">
                    {account.maskedId}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#9b9588]">نسبة العمولة المتعهّد بها</div>
                  <div dir="ltr" className="mt-0.5 text-right font-mono-num font-semibold text-[#e4c890]">
                    {account.pledgeCommissionRatePct ?? commissionRatePct}%
                  </div>
                </div>
              </div>
            </div>

            {/* Signed Commission Pledge Certificate */}
            <div className="rounded-xl border border-[#c9a96e]/35 bg-black/40 p-5">
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#e4c890]">
                  <FileSignature className="h-4 w-4" />
                  <span>وثيقة التعهد بدفع عمولة المنصة</span>
                </div>
                <span className="flex items-center gap-1 text-[11px] text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>موقّع بتاريخ {account.pledgeSignedAt ?? account.createdAt}</span>
                </span>
              </div>
              <p className="mt-3 text-xs leading-loose text-[#dfd8c8]">
                {buildCommissionPledgeText({
                  fullName: account.fullName,
                  maskedId: account.maskedId,
                  commissionRatePct: account.pledgeCommissionRatePct ?? commissionRatePct,
                })}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex cursor-pointer items-center gap-1.5 rounded-md border border-white/15 px-3.5 py-2 text-xs text-[#d6cdbc] hover:border-[#c9a96e]/50 hover:text-[#f3efe6]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>طباعة التعهد</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="flex cursor-pointer items-center gap-1.5 rounded-md border border-[#c9a96e]/35 bg-[#c9a96e]/10 px-3.5 py-2 text-xs font-medium text-[#e4c890] hover:bg-[#c9a96e]/20"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>تحديث الهوية / تجديد التعهد</span>
                </button>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="flex cursor-pointer items-center gap-1.5 rounded-md border border-red-400/25 px-3.5 py-2 text-xs text-[#e08c7a] hover:bg-red-500/10"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {/* Step 1: Google Account Info */}
            <section className="space-y-2.5 rounded-xl border border-white/10 bg-black/30 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-xs font-semibold text-[#e4c890]">
                  <GoogleMark />
                  <span>1. بيانات حساب Google</span>
                </h3>
                <span className="text-[10px] text-[#8f887b]">حساب محلي تجريبي</span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] text-[#9b9588]">الاسم الكامل (كما في الهوية)</span>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="مثال: أحمد محمد العتيبي"
                    className="w-full rounded-md border border-white/15 bg-[#0c0d11] px-3 py-2 text-xs text-[#f3efe6] placeholder:text-[#655f55] focus:border-[#c9a96e] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-[11px] text-[#9b9588]">بريد Google الإلكتروني</span>
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@gmail.com"
                    className="w-full rounded-md border border-white/15 bg-[#0c0d11] px-3 py-2 text-left text-xs text-[#f3efe6] placeholder:text-[#655f55] focus:border-[#c9a96e] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-[11px] text-[#9b9588]">
                    رقم الجوال <span className="text-[#e4c890]">* (مطلوب للتواصل)</span>
                  </span>
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+966 50 123 4567"
                    className="w-full rounded-md border border-white/15 bg-[#0c0d11] px-3 py-2 text-left font-mono-num text-xs text-[#f3efe6] placeholder:text-[#655f55] focus:border-[#c9a96e] focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-[11px] text-[#9b9588]">المدينة (اختياري)</span>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="الرياض / دبي / الدوحة"
                    className="w-full rounded-md border border-white/15 bg-[#0c0d11] px-3 py-2 text-xs text-[#f3efe6] placeholder:text-[#655f55] focus:border-[#c9a96e] focus:outline-none"
                  />
                </label>
              </div>
            </section>

            {/* Step 2: Identity Number */}
            <section className="space-y-2.5 rounded-xl border border-white/10 bg-black/30 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-xs font-semibold text-[#e4c890]">
                  <ShieldCheck className="h-4 w-4 text-[#c9a96e]" />
                  <span>2. توثيق رقم الهوية</span>
                </h3>
                <span className="text-[10px] text-[#8f887b]">يُعرض مموّهاً فقط</span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] text-[#9b9588]">نوع الوثيقة</span>
                  <select
                    value={idType}
                    onChange={(e) => setIdType(e.target.value as IdentityDocType)}
                    className="w-full rounded-md border border-white/15 bg-[#0c0d11] px-3 py-2 text-xs text-[#f3efe6] focus:border-[#c9a96e] focus:outline-none"
                  >
                    {IDENTITY_DOC_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.labelAr}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1 block text-[11px] text-[#9b9588]">
                    رقم الهوية ({selectedDocMeta.hintAr})
                  </span>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    autoComplete="off"
                    value={idNumber}
                    onChange={(e) => setIdNumber(sanitizeIdentityInput(e.target.value))}
                    placeholder={selectedDocMeta.placeholder}
                    className="w-full rounded-md border border-white/15 bg-[#0c0d11] px-3 py-2 text-left font-mono-num text-xs text-[#f3efe6] placeholder:text-[#655f55] focus:border-[#c9a96e] focus:outline-none"
                  />
                </label>
              </div>

              {idNumber.trim() && (
                <div className="flex items-center justify-between rounded-md border border-white/8 bg-white/[0.02] px-3 py-1.5 text-[11px]">
                  <span className="text-[#9b9588]">الشكل الذي سيظهر في التعهد والسجل:</span>
                  <span dir="ltr" className="font-mono-num text-[#e4c890]">
                    {maskedPreview}
                  </span>
                </div>
              )}
            </section>

            {/* Step 3: Commission Payment Pledge */}
            <section className="space-y-2.5 rounded-xl border border-[#c9a96e]/35 bg-[#c9a96e]/6 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-xs font-semibold text-[#e4c890]">
                  <FileSignature className="h-4 w-4 text-[#c9a96e]" />
                  <span>3. التعهد بدفع عمولة المنصة</span>
                </h3>
                <span dir="ltr" className="font-mono-num text-xs font-semibold text-[#f3efe6]">
                  {commissionRatePct}%
                </span>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0d0f14] p-3.5 text-xs leading-loose text-[#dfd8c8]">
                {pledgeText}
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#f3efe6]">
                <input
                  type="checkbox"
                  checked={pledgeAccepted}
                  onChange={(e) => setPledgeAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#c9a96e]"
                />
                <span>
                  أقرّ وأتعهد بدفع عمولة منصة <strong className="font-serif-latin text-[#e4c890]">DAR AL-TAJ</strong> بنسبة{' '}
                  <span dir="ltr" className="font-mono-num text-[#e4c890]">{commissionRatePct}%</span> من قيمة كل عملية بيع، وبصحة رقم الهوية المدخل أعلاه.
                </span>
              </label>
            </section>

            {errorMsg && (
              <div className="flex items-center gap-2 rounded-md border border-[#e07a5f]/35 bg-[#e07a5f]/10 px-3 py-2 text-xs text-[#f1a08a]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-md bg-[#c9a96e] px-5 py-2.5 text-sm font-semibold text-[#111216] transition-colors hover:bg-[#dfc28b] disabled:opacity-60"
              >
                <GoogleMark />
                <span>{submitting ? 'جارٍ التوثيق...' : 'تسجيل الدخول وتوثيق الهوية والتعهد'}</span>
              </button>
              {account && (
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="cursor-pointer rounded-md border border-white/15 px-4 py-2.5 text-xs text-[#d6cdbc] hover:bg-white/5"
                >
                  إلغاء
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
