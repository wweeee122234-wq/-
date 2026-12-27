import { ShoppingBag } from 'lucide-react';
import { AppSectionId } from '../types/marketplace';

interface HeaderProps {
  activeSection: AppSectionId;
  cartCount: number;
  ordersCount: number;
  messagesCount: number;
  isGmailConnected: boolean;
  onSelectSection: (section: AppSectionId) => void;
  onOpenCart: () => void;
  onOpenOrders: () => void;
  onOpenMessages: () => void;
  onOpenGmail: () => void;
  onOpenContacts: () => void;
}

const NAV_ITEMS: { id: AppSectionId; label: string }[] = [
  { id: 'store', label: 'المتجر' },
  { id: 'sell', label: 'بع ساعتك' },
];

export function Header({
  activeSection,
  cartCount,
  ordersCount,
  messagesCount,
  isGmailConnected,
  onSelectSection,
  onOpenCart,
  onOpenOrders,
  onOpenMessages,
  onOpenGmail,
  onOpenContacts,
}: HeaderProps) {
  return (
    <header className="fixed inset-x-0 top-0 z-40 border-b border-[#c9a96e]/15 bg-[#0a0b0e]">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 md:px-8">
        {/* Zone 1: Single-element English Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectSection('store')}
          dir="ltr"
          className="font-serif-latin text-xl font-semibold tracking-[0.18em] text-[#f3efe6] uppercase whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#dfc28b] focus-visible:outline-none md:text-2xl"
        >
          DAR AL-TAJ
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="التنقل الرئيسي" className="hidden md:flex items-center gap-6">
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`whitespace-nowrap shrink-0 cursor-pointer border-b pb-0.5 text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c9a96e] ${
                  isActive
                    ? 'border-[#c9a96e] text-[#f3efe6]'
                    : 'border-transparent text-[#aba496] hover:border-[#c9a96e]/50 hover:text-[#f3efe6]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onOpenMessages}
            className="whitespace-nowrap shrink-0 cursor-pointer border-b border-transparent pb-0.5 text-sm text-[#aba496] transition-colors duration-200 hover:border-[#c9a96e]/50 hover:text-[#f3efe6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c9a96e]"
          >
            الرسائل{messagesCount > 0 ? ` (${messagesCount})` : ''}
          </button>
          <button
            type="button"
            onClick={onOpenOrders}
            className="whitespace-nowrap shrink-0 cursor-pointer border-b border-transparent pb-0.5 text-sm text-[#aba496] transition-colors duration-200 hover:border-[#c9a96e]/50 hover:text-[#f3efe6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c9a96e]"
          >
            طلباتي{ordersCount > 0 ? ` (${ordersCount})` : ''}
          </button>
          <button
            type="button"
            onClick={onOpenGmail}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border-b border-transparent pb-0.5 text-sm text-[#aba496] transition-colors duration-200 hover:border-[#c9a96e]/50 hover:text-[#f3efe6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c9a96e]"
          >
            <span dir="ltr">Gmail</span>
            {isGmailConnected && (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenContacts}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border-b border-transparent pb-0.5 text-sm text-[#aba496] transition-colors duration-200 hover:border-[#c9a96e]/50 hover:text-[#f3efe6] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#c9a96e]"
          >
            <span>جهات الاتصال</span>
            {isGmailConnected && (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            )}
          </button>
        </nav>

        {/* Zone 3: Primary Cart CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenCart}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer rounded-md bg-[#c9a96e] px-3.5 py-2 text-xs font-semibold text-[#111216] transition-colors duration-200 hover:bg-[#dec28c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dec28c]"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>السلة</span>
            <span dir="ltr" className="font-mono-num">
              ({cartCount})
            </span>
          </button>
        </div>
      </div>

      {/* Compact mobile section tabs */}
      <nav
        aria-label="تنقل الجوال"
        className="flex items-center justify-between gap-3 overflow-x-auto border-t border-white/6 bg-[#0b0c10] px-3 py-2 md:hidden"
      >
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectSection(item.id)}
            className={`whitespace-nowrap shrink-0 text-[11px] font-medium ${
              activeSection === item.id ? 'text-[#dfc28b]' : 'text-[#9e978a]'
            }`}
          >
            {item.label}
          </button>
        ))}
        <button
          type="button"
          onClick={onOpenMessages}
          className="whitespace-nowrap shrink-0 text-[11px] font-medium text-[#9e978a]"
        >
          الرسائل{messagesCount > 0 ? ` (${messagesCount})` : ''}
        </button>
        <button
          type="button"
          onClick={onOpenOrders}
          className="whitespace-nowrap shrink-0 text-[11px] font-medium text-[#9e978a]"
        >
          طلباتي
        </button>
        <button
          type="button"
          onClick={onOpenGmail}
          className="whitespace-nowrap shrink-0 text-[11px] font-medium text-[#9e978a]"
        >
          <span dir="ltr">Gmail</span>
        </button>
        <button
          type="button"
          onClick={onOpenContacts}
          className="whitespace-nowrap shrink-0 text-[11px] font-medium text-[#9e978a]"
        >
          جهات الاتصال
        </button>
      </nav>
    </header>
  );
}
