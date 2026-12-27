import { ShieldCheck, Lock, Landmark } from 'lucide-react';
import { AppSectionId } from '../types/marketplace';

interface FooterProps {
  commissionRatePct: number;
  onSelectSection: (section: AppSectionId) => void;
  onOpenMessages: () => void;
  onOpenOrders: () => void;
  onOpenGmail: () => void;
  onOpenContacts: () => void;
  onOpenCommissionPayment: () => void;
}

export function Footer({
  commissionRatePct,
  onSelectSection,
  onOpenMessages,
  onOpenOrders,
  onOpenGmail,
  onOpenContacts,
  onOpenCommissionPayment,
}: FooterProps) {
  return (
    <footer className="border-t border-white/10 bg-[#08090c] pt-14 pb-10">
      <div className="mx-auto max-w-7xl px-4 md:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <div dir="ltr" className="text-right font-serif-latin text-2xl font-semibold tracking-[0.2em] text-[#f3efe6]">
              DAR AL-TAJ
            </div>
            <p className="mt-3 max-w-sm text-xs leading-relaxed text-[#9b9588]">
              دار متخصصة في بيع وشراء واستبدال الساعات السويسرية الفاخرة الجديدة والمستعملة
              بشفافية كاملة وعمولة منصة واضحة.
            </p>
            <div className="mt-4 flex items-center gap-4 text-[11px] text-[#b5ad9e]">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#c9a96e]" />
                <span>حساب عمولة منفصل للمنصة</span>
              </span>
              <span className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-[#c9a96e]" />
                <span>بيانات التحويل محمية ومخفية</span>
              </span>
            </div>
          </div>

          <div className="md:col-span-3">
            <h3 className="text-xs font-semibold text-[#c9a96e]">الأقسام</h3>
            <ul className="mt-3 space-y-2 text-xs text-[#a69f92]">
              <li>
                <button
                  type="button"
                  onClick={() => onSelectSection('store')}
                  className="cursor-pointer transition-colors hover:text-[#f3efe6]"
                >
                  المتجر والمعروض حالياً
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onSelectSection('sell')}
                  className="cursor-pointer transition-colors hover:text-[#f3efe6]"
                >
                  بع ساعتك مع التقييم الذكي
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenMessages}
                  className="cursor-pointer transition-colors hover:text-[#f3efe6]"
                >
                  المحادثات بين البائع والمشتري
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenOrders}
                  className="cursor-pointer transition-colors hover:text-[#f3efe6]"
                >
                  تتبع الطلبات والإيصالات
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenGmail}
                  className="cursor-pointer transition-colors hover:text-[#f3efe6]"
                >
                  بريد <span dir="ltr">Gmail</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenContacts}
                  className="cursor-pointer transition-colors hover:text-[#f3efe6]"
                >
                  جهات الاتصال (<span dir="ltr">Contacts</span>)
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-xs font-semibold text-[#c9a96e]">الفروع وطرق الدفع</h3>
            <p className="mt-3 text-xs text-[#a69f92]">
              الرياض · دبي · الدوحة · استشارات خاصة بالموعد المسبق
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-[#c6beb0]">
              <button
                type="button"
                onClick={onOpenCommissionPayment}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#c9a96e]/35 bg-[#c9a96e]/10 px-3 py-1.5 text-[#e4c890] transition-colors hover:bg-[#c9a96e]/20"
              >
                <Landmark className="h-3.5 w-3.5" />
                <span>التحويل البنكي لدفع العمولة</span>
              </button>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-6 text-[11px] text-[#787266]">
          <span dir="ltr">© 2026 DAR AL-TAJ Horology. All rights reserved.</span>
          <span>
            عمولة المنصة: <span dir="ltr" className="font-mono-num text-[#c9a96e]">{commissionRatePct}%</span> · الشحن مجاني فوق 10,000 $
          </span>
        </div>
      </div>
    </footer>
  );
}
