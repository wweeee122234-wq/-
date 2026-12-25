import { useEffect, useState } from 'react';
import {
  X,
  MessageSquare,
  Phone,
  MessageCircle,
  Send,
  Trash2,
} from 'lucide-react';
import { MessageThread, UserAccount } from '../types/marketplace';
import {
  buildTelHref,
  buildWhatsAppInquiryUrl,
} from '../utils/marketplaceLogic';

interface MessagesModalProps {
  open: boolean;
  threads: MessageThread[];
  initialThreadId?: string | null;
  account: UserAccount | null;
  onClose: () => void;
  onSendReply: (
    threadId: string,
    payload: { senderRole: 'buyer' | 'seller'; senderName: string; senderPhone?: string; body: string }
  ) => void;
  onDeleteThread: (threadId: string) => void;
}

export function MessagesModal({
  open,
  threads,
  initialThreadId,
  account,
  onClose,
  onSendReply,
  onDeleteThread,
}: MessagesModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(initialThreadId ?? null);
  const [senderRole, setSenderRole] = useState<'buyer' | 'seller'>('buyer');
  const [replyText, setReplyText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    if (initialThreadId && threads.some((t) => t.id === initialThreadId)) {
      setSelectedId(initialThreadId);
    } else if (threads.length > 0 && (!selectedId || !threads.some((t) => t.id === selectedId))) {
      setSelectedId(threads[0].id);
    } else if (threads.length === 0) {
      setSelectedId(null);
    }
  }, [open, initialThreadId, threads, selectedId]);

  if (!open) return null;

  const activeThread = threads.find((t) => t.id === selectedId) ?? threads[0] ?? null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread) return;
    const cleanBody = replyText.trim();
    if (!cleanBody) {
      setErrorMsg('اكتب نص الرسالة أولاً.');
      return;
    }
    setErrorMsg('');
    const senderName =
      senderRole === 'seller'
        ? activeThread.sellerNameAr
        : account?.fullName || activeThread.buyerName || 'مشتري';
    const senderPhone =
      senderRole === 'seller'
        ? activeThread.sellerPhone
        : account?.phone || activeThread.buyerPhone;

    onSendReply(activeThread.id, {
      senderRole,
      senderName,
      senderPhone,
      body: cleanBody,
    });
    setReplyText('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="الرسائل والمحادثات بين البائع والمشتري"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#c9a96e]/30 bg-[#111318] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-6 py-4">
          <div>
            <span
              dir="ltr"
              className="inline-block font-serif-latin text-xs tracking-[0.16em] text-[#c9a96e]"
            >
              DAR AL-TAJ · MESSAGES
            </span>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#f3efe6]">
              المحادثات بين البائع والمشتري
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الرسائل"
            className="shrink-0 cursor-pointer rounded-md p-2 text-[#9b9588] transition-colors hover:bg-white/10 hover:text-[#f3efe6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {threads.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            <MessageSquare className="h-10 w-10 text-[#8f887b]" />
            <p className="mt-3 font-display text-xl text-[#d6cdbc]">لا توجد محادثات بعد</p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-[#8f887b]">
              افتح تفاصيل أي ساعة من المتجر للتواصل المباشر مع البائع عبر الاتصال أو واتساب أو إرسال رسالة داخل المنصة.
            </p>
          </div>
        ) : (
          <div className="grid min-h-[440px] flex-1 grid-cols-1 overflow-hidden md:grid-cols-12">
            {/* Threads sidebar */}
            <aside className="atelier-scroll max-h-56 overflow-y-auto border-b border-white/10 bg-[#0d0f14] md:col-span-4 md:max-h-none md:border-b-0 md:border-l">
              {threads.map((thr) => {
                const isActive = activeThread?.id === thr.id;
                const lastMsg = thr.messages[thr.messages.length - 1];
                return (
                  <button
                    key={thr.id}
                    type="button"
                    onClick={() => setSelectedId(thr.id)}
                    className={`flex w-full cursor-pointer items-center gap-3 border-b border-white/6 px-4 py-3 text-right transition-colors ${
                      isActive ? 'bg-[#c9a96e]/12' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md border border-white/10 bg-black/40">
                      {thr.listingImageUrl ? (
                        <img
                          src={thr.listingImageUrl}
                          alt={thr.listingTitleAr}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[9px] text-[#c9a96e]">
                          {thr.listingBrand}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-[#f3efe6]">
                        {thr.listingTitleAr}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-[#c9a96e]">
                        {thr.sellerNameAr}
                      </div>
                      {lastMsg && (
                        <div className="mt-0.5 truncate text-[11px] text-[#8f887b]">
                          {lastMsg.body}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </aside>

            {/* Active thread */}
            {activeThread && (
              <div className="flex flex-1 flex-col overflow-hidden md:col-span-8">
                {/* Thread header with Call / WhatsApp / Delete */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#101218] px-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#f3efe6]">
                      {activeThread.listingTitleAr}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#9b9588]">
                      <span>البائع: {activeThread.sellerNameAr}</span>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr" className="font-mono-num text-[#e4c890]">
                        {activeThread.sellerPhone}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={buildTelHref(activeThread.sellerPhone)}
                      className="flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-[#f3efe6] hover:border-[#c9a96e]/50"
                    >
                      <Phone className="h-3.5 w-3.5 text-[#c9a96e]" />
                      <span>اتصال</span>
                    </a>
                    <a
                      href={buildWhatsAppInquiryUrl(
                        activeThread.sellerPhone,
                        activeThread.listingTitleAr,
                        activeThread.listingReference
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-300 hover:bg-emerald-500/20"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>واتساب</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => onDeleteThread(activeThread.id)}
                      aria-label="حذف المحادثة"
                      className="cursor-pointer rounded-md border border-white/10 p-1.5 text-[#c7806c] hover:bg-white/5"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Messages stream */}
                <div className="atelier-scroll flex-1 space-y-3 overflow-y-auto px-4 py-4">
                  {activeThread.messages.map((msg) => {
                    const isBuyer = msg.senderRole === 'buyer';
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isBuyer ? 'justify-start' : 'justify-end'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-xl border px-3.5 py-2.5 text-xs ${
                            isBuyer
                              ? 'border-[#c9a96e]/35 bg-[#c9a96e]/10 text-[#f5efe2]'
                              : 'border-white/12 bg-white/[0.04] text-[#e6dfd1]'
                          }`}
                        >
                          <div className="mb-1 flex flex-wrap items-center gap-2 text-[10px]">
                            <span className={isBuyer ? 'font-semibold text-[#e4c890]' : 'font-semibold text-emerald-300'}>
                              {isBuyer ? 'مشتري' : 'بائع'} · {msg.senderName}
                            </span>
                            {msg.senderPhone && (
                              <span dir="ltr" className="font-mono-num text-[#9b9588]">
                                {msg.senderPhone}
                              </span>
                            )}
                          </div>
                          <p className="leading-relaxed">{msg.body}</p>
                          <div className="mt-1 text-[9px] text-[#8f887b]">{msg.createdAt}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Reply composer */}
                <form
                  onSubmit={handleSubmit}
                  className="space-y-2 border-t border-white/10 bg-[#0d0f14] px-4 py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2">
                      <span className="text-[#9b9588]">إرسال كـ:</span>
                      <button
                        type="button"
                        onClick={() => setSenderRole('buyer')}
                        className={`cursor-pointer rounded border px-2.5 py-0.5 transition-colors ${
                          senderRole === 'buyer'
                            ? 'border-[#c9a96e]/50 bg-[#c9a96e]/15 text-[#eed8ab]'
                            : 'border-white/12 text-[#9b9588] hover:text-[#f3efe6]'
                        }`}
                      >
                        مشتري
                      </button>
                      <button
                        type="button"
                        onClick={() => setSenderRole('seller')}
                        className={`cursor-pointer rounded border px-2.5 py-0.5 transition-colors ${
                          senderRole === 'seller'
                            ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                            : 'border-white/12 text-[#9b9588] hover:text-[#f3efe6]'
                        }`}
                      >
                        بائع
                      </button>
                    </div>
                    {errorMsg && <span className="text-[#e07a5f]">{errorMsg}</span>}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={
                        senderRole === 'buyer'
                          ? 'اكتب رسالتك للبائع...'
                          : 'اكتب ردّك للمشتري...'
                      }
                      className="flex-1 rounded-md border border-white/15 bg-black/40 px-3 py-2 text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="flex cursor-pointer items-center gap-1.5 rounded-md bg-[#c9a96e] px-4 py-2 text-xs font-semibold text-[#111216] transition-colors hover:bg-[#dfc28b]"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>إرسال</span>
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
