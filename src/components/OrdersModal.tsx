import { useState } from 'react';
import { X, Package, ShieldCheck, Truck, CheckCircle2, Search, Mail } from 'lucide-react';
import { MarketplaceOrder } from '../types/marketplace';
import { formatUsdPrice } from '../utils/marketplaceLogic';

interface OrdersModalProps {
  open: boolean;
  orders: MarketplaceOrder[];
  onSendReceiptViaGmail?: (order: MarketplaceOrder) => void;
  onClose: () => void;
}

export function OrdersModal({ open, orders, onSendReceiptViaGmail, onClose }: OrdersModalProps) {
  const [lookupNum, setLookupNum] = useState('');
  const [lookupResult, setLookupResult] = useState<{
    orderNumber: string;
    statusLabelAr: string;
    city: string;
    totalUsd: number;
  } | null>(null);
  const [lookupError, setLookupError] = useState('');

  if (!open) return null;

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = lookupNum.trim().toUpperCase().replace(/^#/, '');
    if (!cleaned) return;
    setLookupError('');
    setLookupResult(null);

    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(cleaned)}`);
      const data = await res.json();
      if (!res.ok) {
        setLookupError(data.error || 'لم يتم العثور على هذا الطلب.');
        return;
      }
      setLookupResult(data);
    } catch {
      setLookupError('تعذر الاتصال بالخادم للتحقق من الطلب.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="طلباتي وتتبع الشحن"
      onClick={onClose}
    >
      <div
        className="atelier-scroll relative max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-[#c9a96e]/30 bg-[#111318] p-6 shadow-2xl md:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق نافذة الطلبات"
          className="absolute left-4 top-4 cursor-pointer rounded-md p-2 text-[#9b9588] transition-colors hover:bg-white/10 hover:text-[#f3efe6]"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 className="font-display text-3xl font-bold text-[#f3efe6]">طلباتي وتتبع الشحن</h2>
        <p className="mt-1 text-xs text-[#9b9588]">
          تابع حالة طلباتك السابقة وإيصالات الدفع، أو تحقق برقم الطلب مباشرة من الخادم.
        </p>

        {/* Server Lookup Bar */}
        <form onSubmit={handleLookup} className="mt-5 flex flex-wrap gap-2">
          <label className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute right-3 top-2.5 h-3.5 w-3.5 text-[#8f887b]" />
            <input
              type="text"
              dir="ltr"
              value={lookupNum}
              onChange={(e) => setLookupNum(e.target.value)}
              placeholder="DT-1234"
              className="w-full rounded-md border border-white/15 bg-black/40 py-2 pr-9 pl-3 text-left font-mono-num text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
            />
          </label>
          <button
            type="submit"
            className="cursor-pointer rounded-md bg-[#c9a96e] px-5 py-2 text-xs font-semibold text-[#111216] hover:bg-[#dfc28b]"
          >
            تتبع الطلب
          </button>
        </form>

        {lookupError && <p className="mt-2 text-xs text-[#e07a5f]">{lookupError}</p>}
        {lookupResult && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#c9a96e]/35 bg-[#c9a96e]/10 px-4 py-3 text-xs">
            <div>
              <span dir="ltr" className="font-mono-num font-semibold text-[#e4c890]">
                #{lookupResult.orderNumber}
              </span>
              <span className="mx-2 text-[#9b9588]">·</span>
              <span className="text-[#f3efe6]">{lookupResult.statusLabelAr}</span>
              <span className="mx-2 text-[#9b9588]">·</span>
              <span className="text-[#b5ad9e]">{lookupResult.city}</span>
            </div>
            <span dir="ltr" className="font-mono-num font-semibold text-[#e4c890]">
              {formatUsdPrice(lookupResult.totalUsd)}
            </span>
          </div>
        )}

        <div className="mt-6 space-y-4">
          {orders.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] py-12 text-center">
              <Package className="mx-auto h-8 w-8 text-[#8f887b]" />
              <p className="mt-3 font-display text-xl text-[#d6cdbc]">لا توجد طلبات مسجلة بعد</p>
              <p className="mt-1 text-xs text-[#8f887b]">
                بعد إتمام أي عملية شراء ستظهر هنا مع رقم الإيصال وحالة الطلب والتوصيل.
              </p>
            </div>
          ) : (
            orders.map((order) => (
              <article
                key={order.orderNumber}
                className="rounded-xl border border-white/10 bg-white/[0.025] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span dir="ltr" className="font-mono-num font-semibold text-[#e4c890]">
                        #{order.orderNumber}
                      </span>
                      <span className="text-[#7c7568]">·</span>
                      <span className="text-[#b5ad9e]">{order.createdAt}</span>
                    </div>
                    <div className="mt-1 text-[11px] text-[#9b9588]">
                      {order.paymentLabelAr}
                      {order.cardBrand && order.cardLast4
                        ? ` (${order.cardBrand} •••• ${order.cardLast4})`
                        : ''}
                      {' · '}
                      <span className="text-[#e4c890]">{order.statusLabelAr}</span>
                    </div>
                  </div>
                  <div dir="ltr" className="font-mono-num text-base font-semibold text-[#e4c890]">
                    {formatUsdPrice(order.totalUsd)}
                  </div>
                </div>

                <ul className="mt-3 space-y-1 text-xs text-[#d6cdbc]">
                  {order.lineItems.map((li, idx) => (
                    <li key={idx} className="flex justify-between gap-2">
                      <span>
                        {li.titleAr} × {li.quantity}
                      </span>
                      <span dir="ltr" className="font-mono-num text-[#a8a091]">
                        {formatUsdPrice(li.unitPriceUsd * li.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 space-y-1.5 border-t border-white/8 pt-2.5 text-[11px] text-[#9b9588]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      لحساب المنصة البنكي (عمولة{' '}
                      <span dir="ltr" className="font-mono-num">
                        {order.commissionRatePct ?? 2.5}%
                      </span>
                      ):{' '}
                      <span dir="ltr" className="font-mono-num text-[#e4c890]">
                        {formatUsdPrice(
                          order.platformFeeUsd ??
                            Math.round((order.subtotalUsd ?? order.totalUsd) * 0.025)
                        )}
                      </span>
                    </span>
                    <span>
                      لحساب البائع البنكي:{' '}
                      <span dir="ltr" className="font-mono-num text-emerald-300">
                        {formatUsdPrice(
                          order.sellerPayoutUsd ??
                            Math.max(
                              0,
                              (order.subtotalUsd ?? order.totalUsd) -
                                (order.platformFeeUsd ??
                                  Math.round((order.subtotalUsd ?? order.totalUsd) * 0.025))
                            )
                        )}
                      </span>
                    </span>
                  </div>
                  {(order.commissionAccountMasked || order.sellerBankSummary || order.buyerBankName || order.buyerIbanMasked) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#8f887b]">
                      <span>
                        {order.sellerBankSummary ? `البائع: ${order.sellerBankSummary}` : ''}
                        {(order.buyerBankName || order.buyerIbanMasked)
                          ? ` · المشتري: ${[order.buyerBankName, order.buyerIbanMasked].filter(Boolean).join(' ')}`
                          : ''}
                      </span>
                      {order.commissionAccountMasked && (
                        <span dir="ltr" className="font-mono-num text-[#c9a96e]">
                          {order.commissionAccountMasked}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Compact Progress Timeline */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-3 text-[10px]">
                  <div className="grid flex-1 grid-cols-3 gap-2">
                    <div className="flex items-center gap-1.5 text-[#e4c890]">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>تأكيد الطلب</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[#9b9588]">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>تجهيز الطلب</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[#9b9588]">
                      <Truck className="h-3.5 w-3.5 shrink-0" />
                      <span>التسليم والشحن</span>
                    </div>
                  </div>
                  {onSendReceiptViaGmail && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSendReceiptViaGmail(order);
                      }}
                      className="flex cursor-pointer items-center gap-1.5 rounded border border-[#c9a96e]/40 bg-[#c9a96e]/10 px-2.5 py-1 text-[11px] font-medium text-[#e4c890] hover:bg-[#c9a96e]/20"
                    >
                      <Mail className="h-3 w-3" />
                      <span>إرسال الإيصال عبر Gmail</span>
                    </button>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
