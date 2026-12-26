import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  MessageSquare,
  Phone,
  MessageCircle,
  Send,
  Trash2,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { MessageThread, UserAccount, WatchListing } from '../types/marketplace';
import {
  buildChatDraftFromListing,
  buildTelHref,
  buildWhatsAppInquiryUrl,
  isValidMobileNumber,
} from '../utils/marketplaceLogic';
import type { ChatConnectionStatus } from '../services/chatSocket';

interface TypingIndicatorState {
  threadId: string;
  senderRole: 'buyer' | 'seller';
  senderName: string;
  isTyping: boolean;
}

interface MessagesModalProps {
  open: boolean;
  threads: MessageThread[];
  initialThreadId?: string | null;
  pendingListing?: WatchListing | null;
  account: UserAccount | null;
  connectionStatus: ChatConnectionStatus;
  roomOnlineCounts: Record<string, number>;
  typingState: TypingIndicatorState | null;
  onClose: () => void;
  onJoinRoom: (threadId: string, role: 'buyer' | 'seller', name: string) => void;
  onLeaveRoom: () => void;
  onSendTyping: (threadId: string, role: 'buyer' | 'seller', name: string, isTyping: boolean) => void;
  onSendChatMessage: (payload: {
    thread: MessageThread;
    senderRole: 'buyer' | 'seller';
    senderName: string;
    senderPhone?: string;
    buyerName: string;
    buyerPhone?: string;
    body: string;
  }) => void;
  onDeleteThread: (threadId: string) => void;
}

const QUICK_STARTER_PROMPTS = [
  'السلام عليكم، هل الساعة لا تزال متوفرة؟',
  'هل تتوفر إمكانية المعاينة والفحص قبل الشراء؟',
  'هل الصندوق والأوراق الأصلية كاملة مع الساعة؟',
];

export function MessagesModal({
  open,
  threads,
  initialThreadId,
  pendingListing,
  account,
  connectionStatus,
  roomOnlineCounts,
  typingState,
  onClose,
  onJoinRoom,
  onLeaveRoom,
  onSendTyping,
  onSendChatMessage,
  onDeleteThread,
}: MessagesModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(initialThreadId ?? null);
  const [senderRole, setSenderRole] = useState<'buyer' | 'seller'>('buyer');
  const [buyerName, setBuyerName] = useState(account?.fullName ?? '');
  const [buyerPhone, setBuyerPhone] = useState(account?.phone ?? '');
  const [replyText, setReplyText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingStopTimerRef = useRef<number | null>(null);

  const pendingDraft = useMemo(
    () => (pendingListing ? buildChatDraftFromListing(pendingListing, account) : null),
    [pendingListing, account]
  );

  // Merge active persisted threads with an unsent pending listing room if not created yet
  const displayThreads = useMemo(() => {
    if (!pendingDraft) return threads;
    if (threads.some((t) => t.id === pendingDraft.id)) return threads;
    return [pendingDraft, ...threads];
  }, [threads, pendingDraft]);

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    if (initialThreadId && displayThreads.some((t) => t.id === initialThreadId)) {
      setSelectedId(initialThreadId);
    } else if (
      displayThreads.length > 0 &&
      (!selectedId || !displayThreads.some((t) => t.id === selectedId))
    ) {
      setSelectedId(displayThreads[0].id);
    } else if (displayThreads.length === 0) {
      setSelectedId(null);
    }
  }, [open, initialThreadId, displayThreads, selectedId]);

  const activeThread =
    displayThreads.find((t) => t.id === selectedId) ?? displayThreads[0] ?? null;

  useEffect(() => {
    if (!open) return;
    if (account?.fullName && !buyerName.trim()) {
      setBuyerName(account.fullName);
    }
    if (account?.phone && !buyerPhone.trim()) {
      setBuyerPhone(account.phone);
    }
  }, [open, account, buyerName, buyerPhone]);

  useEffect(() => {
    if (!open || !activeThread) return;
    if (activeThread.buyerName && !buyerName.trim()) {
      setBuyerName(activeThread.buyerName);
    }
    if (activeThread.buyerPhone && !buyerPhone.trim()) {
      setBuyerPhone(activeThread.buyerPhone);
    }
  }, [open, activeThread?.id, activeThread?.buyerName, activeThread?.buyerPhone]);

  // Join active WebSocket room for presence & typing notifications
  useEffect(() => {
    if (!open || !activeThread) {
      onLeaveRoom();
      return;
    }
    const resolvedName =
      senderRole === 'seller'
        ? activeThread.sellerNameAr
        : buyerName.trim() || activeThread.buyerName || account?.fullName || 'مشتري';
    onJoinRoom(activeThread.id, senderRole, resolvedName);
  }, [open, activeThread?.id, activeThread?.sellerNameAr, senderRole, onJoinRoom, onLeaveRoom]);

  // Escape closes modal cleanly
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Auto-scroll to latest message
  useEffect(() => {
    if (open && activeThread?.messages.length) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, activeThread?.id, activeThread?.messages.length]);

  useEffect(() => {
    return () => {
      if (typingStopTimerRef.current !== null) {
        window.clearTimeout(typingStopTimerRef.current);
      }
    };
  }, []);

  if (!open) return null;

  const isExistingThread = activeThread ? threads.some((t) => t.id === activeThread.id) : false;
  const activeOnlineCount = activeThread ? roomOnlineCounts[activeThread.id] ?? 1 : 0;
  const activeTyping =
    typingState &&
    activeThread &&
    typingState.threadId === activeThread.id &&
    typingState.isTyping
      ? typingState
      : null;

  const effectiveBuyerName = buyerName.trim() || activeThread?.buyerName || account?.fullName || '';
  const effectiveBuyerPhone = buyerPhone.trim() || activeThread?.buyerPhone || account?.phone || '';

  const handleTextChange = (nextVal: string) => {
    setReplyText(nextVal);
    if (!activeThread) return;
    const senderName =
      senderRole === 'seller'
        ? activeThread.sellerNameAr
        : effectiveBuyerName || 'مشتري';
    onSendTyping(activeThread.id, senderRole, senderName, nextVal.trim().length > 0);
    if (typingStopTimerRef.current !== null) {
      window.clearTimeout(typingStopTimerRef.current);
    }
    typingStopTimerRef.current = window.setTimeout(() => {
      onSendTyping(activeThread.id, senderRole, senderName, false);
    }, 1500);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread) return;
    const cleanBody = replyText.trim();

    if (senderRole === 'buyer') {
      if (effectiveBuyerName.trim().length < 2) {
        setErrorMsg('يرجى إدخال اسمك للتواصل مع البائع.');
        return;
      }
      if (!isValidMobileNumber(effectiveBuyerPhone)) {
        setErrorMsg('رقم الجوال مطلوب. أدخل رقم جوال صحيح ليتمكن البائع من الرد عليك.');
        return;
      }
    }

    if (!cleanBody) {
      setErrorMsg('اكتب نص الرسالة أولاً.');
      return;
    }

    setErrorMsg('');
    const senderName =
      senderRole === 'seller' ? activeThread.sellerNameAr : effectiveBuyerName.trim();
    const senderPhone =
      senderRole === 'seller' ? activeThread.sellerPhone : effectiveBuyerPhone.trim();

    onSendTyping(activeThread.id, senderRole, senderName, false);
    onSendChatMessage({
      thread: activeThread,
      senderRole,
      senderName,
      senderPhone,
      buyerName: effectiveBuyerName.trim() || activeThread.buyerName || 'مشتري',
      buyerPhone: effectiveBuyerPhone.trim() || activeThread.buyerPhone,
      body: cleanBody,
    });
    setReplyText('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="الدردشة المباشرة بين البائع والمشتري"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#c9a96e]/30 bg-[#111318] shadow-2xl sm:max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3 sm:gap-4 sm:px-6 sm:py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                dir="ltr"
                className="inline-block font-serif-latin text-xs tracking-[0.16em] text-[#c9a96e]"
              >
                DAR AL-TAJ · LIVE CHAT
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium ${
                  connectionStatus === 'connected'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                }`}
              >
                {connectionStatus === 'connected' ? (
                  <>
                    <Wifi className="h-3 w-3" />
                    <span>دردشة فورية متصلة</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3" />
                    <span>جارٍ الاتصال المباشر...</span>
                  </>
                )}
              </span>
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-[#f3efe6] sm:text-2xl">
              الدردشة بين البائع والمشتري
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الدردشة"
            className="shrink-0 cursor-pointer rounded-md p-2 text-[#9b9588] transition-colors hover:bg-white/10 hover:text-[#f3efe6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {displayThreads.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            <MessageSquare className="h-10 w-10 text-[#8f887b]" />
            <p className="mt-3 font-display text-xl text-[#d6cdbc]">لا توجد محادثات بعد</p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-[#8f887b]">
              اضغط على «دردشة» في أي ساعة داخل المتجر لبدء محادثة فورية ومباشرة مع البائع داخل المنصة.
            </p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:grid md:min-h-[480px] md:grid-cols-12">
            {/* Threads sidebar */}
            <aside className="atelier-scroll max-h-28 shrink-0 overflow-y-auto border-b border-white/10 bg-[#0d0f14] md:col-span-4 md:max-h-none md:border-b-0 md:border-l">
              {displayThreads.map((thr) => {
                const isActive = activeThread?.id === thr.id;
                const lastMsg = thr.messages[thr.messages.length - 1];
                return (
                  <button
                    key={thr.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(thr.id);
                      setErrorMsg('');
                    }}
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
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-semibold text-[#f3efe6]">
                          {thr.listingTitleAr}
                        </span>
                        {thr.messages.length > 0 && (
                          <span
                            dir="ltr"
                            className="shrink-0 rounded bg-white/8 px-1.5 py-0.5 font-mono-num text-[10px] text-[#e4c890]"
                          >
                            {thr.messages.length}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-[#c9a96e]">
                        {thr.sellerNameAr}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-[#8f887b]">
                        {lastMsg ? lastMsg.body : 'محادثة جديدة — اكتب أول رسالة'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </aside>

            {/* Active thread */}
            {activeThread && (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:col-span-8">
                {/* Thread header with Presence / Call / WhatsApp / Delete */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#101218] px-4 py-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-[#f3efe6]">
                        {activeThread.listingTitleAr}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] text-[#c6beb0]">
                        <Users className="h-3 w-3 text-[#c9a96e]" />
                        <span>
                          {activeOnlineCount > 1
                            ? `${activeOnlineCount} متصلين الآن`
                            : 'الغرفة جاهزة'}
                        </span>
                      </span>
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
                    {isExistingThread && (
                      <button
                        type="button"
                        onClick={() => onDeleteThread(activeThread.id)}
                        aria-label="حذف المحادثة"
                        className="cursor-pointer rounded-md border border-white/10 p-1.5 text-[#c7806c] hover:bg-white/5"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Buyer contact details bar when chatting as buyer and details not yet locked in */}
                {senderRole === 'buyer' && (
                  <div className="grid grid-cols-1 gap-2 border-b border-white/8 bg-[#0e1015] px-4 py-2.5 sm:grid-cols-2">
                    <label className="flex min-w-0 items-center gap-2 text-[11px]">
                      <span className="shrink-0 text-[#9b9588]">اسمك:</span>
                      <input
                        type="text"
                        value={buyerName}
                        onChange={(e) => setBuyerName(e.target.value)}
                        placeholder="أدخل اسمك الكامل"
                        aria-label="اسم المشتري"
                        className="min-w-0 flex-1 rounded border border-white/12 bg-black/40 px-2.5 py-1 text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                      />
                    </label>
                    <label className="flex min-w-0 items-center gap-2 text-[11px]">
                      <span className="shrink-0 text-[#9b9588]">الجوال *:</span>
                      <input
                        type="tel"
                        dir="ltr"
                        value={buyerPhone}
                        onChange={(e) => setBuyerPhone(e.target.value)}
                        placeholder="0501234567"
                        aria-label="رقم جوال المشتري"
                        className="min-w-0 flex-1 rounded border border-white/12 bg-black/40 px-2.5 py-1 text-left font-mono-num text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                      />
                    </label>
                  </div>
                )}

                {/* Messages stream */}
                <div className="atelier-scroll flex-1 space-y-3 overflow-y-auto px-4 py-4">
                  {activeThread.messages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                      <MessageSquare className="h-8 w-8 text-[#c9a96e]/70" />
                      <p className="mt-2.5 text-sm font-medium text-[#e6dfd1]">
                        ابدأ المحادثة مع {activeThread.sellerNameAr}
                      </p>
                      <p className="mt-1 max-w-sm text-xs text-[#8f887b]">
                        يمكنك الاستفسار مباشرة عن حالة الساعة أو المعاينة أو اختيار رسالة جاهزة أدناه:
                      </p>
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        {QUICK_STARTER_PROMPTS.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            onClick={() => setReplyText(prompt)}
                            className="cursor-pointer rounded-md border border-[#c9a96e]/30 bg-[#c9a96e]/8 px-3 py-1.5 text-[11px] text-[#eed8ab] transition-colors hover:bg-[#c9a96e]/20"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    activeThread.messages.map((msg) => {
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
                                : 'border-emerald-500/25 bg-emerald-500/10 text-[#e6f3ec]'
                            }`}
                          >
                            <div className="mb-1 flex flex-wrap items-center gap-2 text-[10px]">
                              <span
                                className={
                                  isBuyer
                                    ? 'font-semibold text-[#e4c890]'
                                    : 'font-semibold text-emerald-300'
                                }
                              >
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
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Typing indicator */}
                {activeTyping && (
                  <div className="border-t border-white/6 bg-[#0d0f14] px-4 py-1.5 text-[11px] text-[#c9a96e]">
                    {activeTyping.senderRole === 'seller' ? 'البائع' : 'المشتري'} ({activeTyping.senderName}) يكتب الآن...
                  </div>
                )}

                {/* Reply composer */}
                <form
                  onSubmit={handleSubmit}
                  className="space-y-2 border-t border-white/10 bg-[#0d0f14] px-4 py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2">
                      <span className="text-[#9b9588]">الصفة في المحادثة:</span>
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
                  <div className="flex min-w-0 items-center gap-2">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => handleTextChange(e.target.value)}
                      placeholder={
                        senderRole === 'buyer'
                          ? 'اكتب رسالتك للبائع...'
                          : 'اكتب ردّك للمشتري...'
                      }
                      aria-label="نص رسالة الدردشة"
                      className="min-w-0 flex-1 rounded-md border border-white/15 bg-black/40 px-3 py-2 text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-[#c9a96e] px-3.5 py-2 text-xs font-semibold text-[#111216] transition-colors hover:bg-[#dfc28b] sm:px-4"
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
