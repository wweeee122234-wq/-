import { ShieldCheck, Lock } from 'lucide-react';
import { AppSectionId } from '../types/marketplace';

interface FooterProps {
  commissionRatePct: number;
  onSelectSection: (section: AppSectionId) => void;
  onOpenMessages: () => void;
  onOpenOrders: () => void;
  onOpenAccount: () => void;
}

export function Footer({
  commissionRatePct,
  onSelectSection,
  onOpenMessages,
  onOpenOrders,
  onOpenAccount,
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
              عبر منصة مباشرة بين البائعين والمشترين الموثّقين ببوابات دفع متعددة.
            </p>
            <div className="mt-4 flex items-center gap-4 text-[11px] text-[#b5ad9e]">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#c9a96e]" />
                <span>توثيق البائعين بالهوية والتعهد</span>
              </span>
              <span className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-[#c9a96e]" />
                <span>مدفوعات مشفّرة وآمنة</span>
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
                  onClick={onOpenAccount}
                  className="cursor-pointer transition-colors hover:text-[#f3efe6]"
                >
                  حساب Google والهوية والتعهد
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
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-xs font-semibold text-[#c9a96e]">الفروع وبوابات الدفع</h3>
            <p className="mt-3 text-xs text-[#a69f92]">
              الرياض · دبي · الدوحة · استشارات خاصة بالموعد المسبق
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[10px] font-mono-num text-[#c6beb0]" dir="ltr">
              {['Visa', 'Mastercard', 'Mada', 'Apple Pay', 'Tabby', 'Tamara', 'Bank Wire'].map(
                (label) => (
                  <span
                    key={label}
                    className="rounded border border-white/12 bg-white/[0.03] px-2.5 py-1"
                  >
                    {label}
                  </span>
                )
              )}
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
