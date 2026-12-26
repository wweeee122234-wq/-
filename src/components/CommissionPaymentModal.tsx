import { useEffect, useState } from 'react';
import {
  Calculator,
  Check,
  Copy,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  X,
} from 'lucide-react';
import {
  BANK_WIRE_INFO,
  calculateSellerCommission,
  formatUsdPrice,
} from '../utils/marketplaceLogic';

interface CommissionPaymentModalProps {
  open: boolean;
  commissionRatePct: number;
  onClose: () => void;
}

export function CommissionPaymentModal({
  open,
  commissionRatePct,
  onClose,
}: CommissionPaymentModalProps) {
  const [bankWireInfo, setBankWireInfo] = useState(BANK_WIRE_INFO);
  const [watchPrice, setWatchPrice] = useState('');
  const [ibanVisible, setIbanVisible] = useState(false);
  const [revealedIban, setRevealedIban] = useState<string | null>(null);
  const [revealedRawIban, setRevealedRawIban] = useState<string | null>(null);
  const [loadingIban, setLoadingIban] = useState(false);
  const [copiedField, setCopiedField] = useState<'iban' | 'swift' | null>(null);
  const [fetchError, setFetchError] = useState('');

  useEffect(() => {
    if (!open) {
      setIbanVisible(false);
      setRevealedIban(null);
      setRevealedRawIban(null);
      setCopiedField(null);
      setFetchError('');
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
      })
      .catch(() => {
        // Keep masked fallback details cleanly
      });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const numericPrice = Number(watchPrice);
  const hasValidPrice = Number.isFinite(numericPrice) && numericPrice > 0;
  const calc = hasValidPrice
    ? calculateSellerCommission(numericPrice, commissionRatePct)
    : null;

  const copyText = (text: string, field: 'iban' | 'swift') => {
    try {
      navigator.clipboard?.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Clipboard may be restricted in some environments
    }
  };

  const handleIbanAction = async (mode: 'toggle' | 'copy') => {
    if (mode === 'toggle' && ibanVisible) {
      setIbanVisible(false);
      return;
    }

    setFetchError('');
    let formatted = revealedIban;
    let raw = revealedRawIban;

    if (!formatted || !raw) {
      setLoadingIban(true);
      try {
        const res = await fetch('/api/payments/wire-account', { method: 'POST' });
        if (!res.ok) {
          setFetchError('تعذر جلب رقم الآيبان حالياً، يرجى المحاولة مرة أخرى.');
          return;
        }
        const data = (await res.json()) as {
          iban?: string;
          formattedIban?: string;
        };
        raw = data.iban || null;
        formatted = data.formattedIban || data.iban || null;
        setRevealedRawIban(raw);
        setRevealedIban(formatted);
      } catch {
        setFetchError('تعذر الاتصال بالخادم، يرجى المحاولة مرة أخرى.');
        return;
      } finally {
        setLoadingIban(false);
      }
    }

    if (mode === 'toggle' && formatted) {
      setIbanVisible(true);
    }
    if (mode === 'copy' && (raw || formatted)) {
      copyText(raw || formatted || '', 'iban');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="commission-payment-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-xl border border-[#c9a96e]/35 bg-[#111318] text-[#f3efe6] shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#0c0e13] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#c9a96e]/35 bg-[#c9a96e]/10 text-[#e4c890]">
              <Landmark className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 id="commission-payment-title" className="text-base font-bold text-[#f5f0e6]">
                دفع عمولة المنصة
              </h2>
              <p className="text-[11px] text-[#a69f92]">
                الحساب البنكي المخصّص لتحصيل العمولة فقط ({commissionRatePct}%)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة دفع العمولة"
            className="cursor-pointer rounded-md p-1.5 text-[#9b9588] transition-colors hover:bg-white/5 hover:text-[#f3efe6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Quick Commission Calculator */}
          <div className="rounded-lg border border-white/10 bg-[#0b0c10] p-4">
            <label className="block">
              <span className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#d6cdbc]">
                <Calculator className="h-3.5 w-3.5 text-[#c9a96e]" />
                <span>احسب قيمة العمولة حسب سعر الساعة (بالدولار)</span>
              </span>
              <input
                type="number"
                dir="ltr"
                min={0}
                step="any"
                value={watchPrice}
                onChange={(e) => setWatchPrice(e.target.value)}
                placeholder="مثال: 20000"
                className="w-full rounded-md border border-white/15 bg-black/50 px-3 py-2 text-left font-mono-num text-sm text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
              />
            </label>

            {calc && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-md border border-[#c9a96e]/30 bg-[#c9a96e]/10 px-3 py-2.5 text-xs">
                <span className="text-[#e6cfa2]">
                  قيمة العمولة المستحقة (<span dir="ltr" className="font-mono-num">{calc.commissionRatePct}%</span>)
                </span>
                <span dir="ltr" className="font-mono-num text-base font-bold text-[#e4c890]">
                  {formatUsdPrice(calc.platformFeeUsd)}
                </span>
              </div>
            )}
          </div>

          {/* Platform Bank Account (Masked by Default) */}
          <div className="space-y-3 rounded-lg border border-[#c9a96e]/30 bg-[#0b0c10] p-4">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#e4c890]">بيانات التحويل البنكي للمنصة</span>
              <span className="inline-flex items-center gap-1 text-[10px] text-[#9b9588]">
                <Lock className="h-3 w-3 text-[#c9a96e]" />
                <span>مخفي افتراضياً</span>
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#9b9588]">البنك</span>
                <span dir="ltr" className="text-left text-[#f3efe6]">
                  {bankWireInfo.bankName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#9b9588]">المستفيد</span>
                <span dir="ltr" className="text-[#f3efe6]">
                  {bankWireInfo.beneficiary}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-[#08090c] px-3 py-2.5">
                <span className="text-[#9b9588]">IBAN</span>
                <div className="flex flex-wrap items-center gap-2">
                  <span dir="ltr" className="font-mono-num text-xs text-[#e4c890]">
                    {ibanVisible && revealedIban ? revealedIban : bankWireInfo.maskedIban}
                  </span>
                  <button
                    type="button"
                    disabled={loadingIban}
                    onClick={() => void handleIbanAction('toggle')}
                    aria-label={ibanVisible ? 'إخفاء رقم الآيبان' : 'إظهار رقم الآيبان'}
                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/15 px-2 py-1 text-[10px] text-[#d6cdbc] transition-colors hover:border-[#c9a96e]/50 hover:text-[#f3efe6] disabled:opacity-60"
                  >
                    {ibanVisible ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    <span>{loadingIban ? '...' : ibanVisible ? 'إخفاء' : 'إظهار'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={loadingIban}
                    onClick={() => void handleIbanAction('copy')}
                    aria-label="نسخ رقم الآيبان"
                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#c9a96e]/35 bg-[#c9a96e]/10 px-2 py-1 text-[10px] text-[#e4c890] transition-colors hover:bg-[#c9a96e]/20 disabled:opacity-60"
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
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[#9b9588]">SWIFT</span>
                <div className="flex items-center gap-2">
                  <span dir="ltr" className="font-mono-num text-[#f3efe6]">
                    {bankWireInfo.swift}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(bankWireInfo.swift, 'swift')}
                    aria-label="نسخ رمز سويفت"
                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-[10px] text-[#d6cdbc] hover:border-[#c9a96e]/50 hover:text-[#f3efe6]"
                  >
                    {copiedField === 'swift' ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedField === 'swift' ? 'تم' : 'نسخ'}</span>
                  </button>
                </div>
              </div>
            </div>

            {fetchError && <p className="text-[11px] text-[#e07a5f]">{fetchError}</p>}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full cursor-pointer rounded-md border border-white/15 bg-white/[0.03] py-2.5 text-xs font-medium text-[#e6dfd1] transition-colors hover:border-[#c9a96e]/50 hover:text-[#f3efe6]"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
