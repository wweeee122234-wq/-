import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  X,
  Mail,
  Search,
  RefreshCw,
  Send,
  Trash2,
  Inbox,
  FileText,
  Star,
  AlertCircle,
  LogOut,
  MailOpen,
  PenSquare,
  CheckCircle2,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import {
  createGmailDraft,
  fetchGmailLabels,
  fetchGmailProfile,
  getGmailMessageDetail,
  GmailLabel,
  GmailMessageDetail,
  GmailMessageSummary,
  GmailProfile,
  GmailUnauthorizedError,
  listGmailMessages,
  markGmailMessageRead,
  sendGmailEmail,
  trashGmailMessage,
} from '../services/gmailApi';
import { GoogleSignInButton } from './GoogleSignInButton';

export interface GmailComposeDraft {
  to: string;
  subject: string;
  body: string;
  threadId?: string;
}

interface GmailModalProps {
  open: boolean;
  isCheckingAuth: boolean;
  needsAuth: boolean;
  googleUser: User | null;
  accessToken: string | null;
  isLoggingIn: boolean;
  authNotice: string | null;
  initialCompose: GmailComposeDraft | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onUnauthorized: () => void;
  onClearInitialCompose: () => void;
  onClose: () => void;
}

type FolderFilterId = 'INBOX' | 'SENT' | 'STARRED' | 'DRAFT' | 'ALL';

const FOLDER_TABS: { id: FolderFilterId; label: string; icon: typeof Inbox }[] = [
  { id: 'INBOX', label: 'الوارد', icon: Inbox },
  { id: 'SENT', label: 'المرسل', icon: Send },
  { id: 'STARRED', label: 'المميز بنجمة', icon: Star },
  { id: 'DRAFT', label: 'المسودات', icon: FileText },
  { id: 'ALL', label: 'الكل', icon: Mail },
];

type PendingConfirmation =
  | {
      type: 'send';
      to: string;
      subject: string;
      body: string;
      threadId?: string;
    }
  | {
      type: 'trash';
      messageId: string;
      subject: string;
      from: string;
    }
  | {
      type: 'draft';
      to: string;
      subject: string;
      body: string;
    };

export function GmailModal({
  open,
  isCheckingAuth,
  needsAuth,
  googleUser,
  accessToken,
  isLoggingIn,
  authNotice,
  initialCompose,
  onSignIn,
  onSignOut,
  onUnauthorized,
  onClearInitialCompose,
  onClose,
}: GmailModalProps) {
  const [folder, setFolder] = useState<FolderFilterId>('INBOX');
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [profile, setProfile] = useState<GmailProfile | null>(null);
  const [labels, setLabels] = useState<GmailLabel[]>([]);
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeDetail, setActiveDetail] = useState<GmailMessageDetail | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [apiError, setApiError] = useState('');
  const [statusBanner, setStatusBanner] = useState('');

  // Compose state
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeThreadId, setComposeThreadId] = useState<string | undefined>(undefined);
  const [composeError, setComposeError] = useState('');

  // Explicit confirmation modal state (required before any send/trash/draft mutation)
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
  const [mutating, setMutating] = useState(false);

  const loadMailbox = useCallback(async () => {
    if (!accessToken || needsAuth) return;
    setLoadingList(true);
    setApiError('');
    try {
      const [prof, lbls, msgs] = await Promise.all([
        fetchGmailProfile(accessToken),
        fetchGmailLabels(accessToken),
        listGmailMessages(accessToken, {
          labelId: folder,
          q: submittedQuery,
          maxResults: 15,
        }),
      ]);
      setProfile(prof);
      setLabels(lbls);
      setMessages(msgs);
      if (msgs.length > 0 && !msgs.some((m) => m.id === selectedId)) {
        setSelectedId(msgs[0].id);
      } else if (msgs.length === 0) {
        setSelectedId(null);
        setActiveDetail(null);
      }
    } catch (err: unknown) {
      if (err instanceof GmailUnauthorizedError) {
        setApiError(err.message);
        onUnauthorized();
      } else {
        setApiError(err instanceof Error ? err.message : 'تعذر تحميل رسائل Gmail.');
      }
    } finally {
      setLoadingList(false);
    }
  }, [accessToken, needsAuth, folder, submittedQuery, selectedId, onUnauthorized]);

  useEffect(() => {
    if (!open || needsAuth || !accessToken) return;
    void loadMailbox();
  }, [open, needsAuth, accessToken, folder, submittedQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || !initialCompose) return;
    setComposeTo(initialCompose.to);
    setComposeSubject(initialCompose.subject);
    setComposeBody(initialCompose.body);
    setComposeThreadId(initialCompose.threadId);
    setComposeError('');
    setComposeOpen(true);
    onClearInitialCompose();
  }, [open, initialCompose, onClearInitialCompose]);

  useEffect(() => {
    if (!open || needsAuth || !accessToken || !selectedId) {
      setActiveDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    getGmailMessageDetail(accessToken, selectedId)
      .then((detail) => {
        if (!cancelled) {
          setActiveDetail(detail);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof GmailUnauthorizedError) {
          setApiError(err.message);
          onUnauthorized();
        } else {
          setApiError(err instanceof Error ? err.message : 'تعذر قراءة محتوى الرسالة.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, needsAuth, accessToken, selectedId, onUnauthorized]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingConfirm && !mutating) {
        setPendingConfirm(null);
      } else if (!mutating) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, pendingConfirm, mutating, onClose]);

  if (!open) return null;

  const inboxLabel = labels.find((l) => l.id === 'INBOX');

  const handleOpenCompose = (prefill?: GmailComposeDraft) => {
    setComposeTo(prefill?.to ?? '');
    setComposeSubject(prefill?.subject ?? '');
    setComposeBody(prefill?.body ?? '');
    setComposeThreadId(prefill?.threadId);
    setComposeError('');
    setComposeOpen(true);
  };

  const handleRequestSend = (e: React.FormEvent) => {
    e.preventDefault();
    const to = composeTo.trim();
    const subject = composeSubject.trim();
    const body = composeBody.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      setComposeError('يرجى إدخال بريد إلكتروني صحيح للمستلم.');
      return;
    }
    if (!subject) {
      setComposeError('يرجى إدخال موضوع الرسالة.');
      return;
    }
    if (!body) {
      setComposeError('يرجى كتابة نص الرسالة.');
      return;
    }
    setComposeError('');
    setPendingConfirm({
      type: 'send',
      to,
      subject,
      body,
      threadId: composeThreadId,
    });
  };

  const handleRequestSaveDraft = () => {
    const to = composeTo.trim();
    const subject = composeSubject.trim() || '(بدون موضوع)';
    const body = composeBody.trim();
    if (!to && !body) {
      setComposeError('أدخل المستلم أو نص الرسالة قبل حفظ المسودة.');
      return;
    }
    setComposeError('');
    setPendingConfirm({
      type: 'draft',
      to,
      subject,
      body,
    });
  };

  const handleExecuteConfirmedAction = async () => {
    if (!pendingConfirm || !accessToken) return;
    setMutating(true);
    setApiError('');
    try {
      if (pendingConfirm.type === 'send') {
        await sendGmailEmail(accessToken, {
          to: pendingConfirm.to,
          subject: pendingConfirm.subject,
          body: pendingConfirm.body,
          threadId: pendingConfirm.threadId,
        });
        setComposeOpen(false);
        setComposeTo('');
        setComposeSubject('');
        setComposeBody('');
        setComposeThreadId(undefined);
        setStatusBanner(`تم إرسال الرسالة إلى ${pendingConfirm.to} عبر Gmail بنجاح.`);
        void loadMailbox();
      } else if (pendingConfirm.type === 'draft') {
        await createGmailDraft(accessToken, {
          to: pendingConfirm.to,
          subject: pendingConfirm.subject,
          body: pendingConfirm.body,
        });
        setComposeOpen(false);
        setStatusBanner('تم حفظ المسودة في حساب Gmail الخاص بك.');
        void loadMailbox();
      } else if (pendingConfirm.type === 'trash') {
        await trashGmailMessage(accessToken, pendingConfirm.messageId);
        setMessages((prev) => prev.filter((m) => m.id !== pendingConfirm.messageId));
        if (selectedId === pendingConfirm.messageId) {
          setSelectedId(null);
          setActiveDetail(null);
        }
        setStatusBanner('تم نقل الرسالة إلى سلة المحذوفات في Gmail.');
      }
      setPendingConfirm(null);
    } catch (err: unknown) {
      setPendingConfirm(null);
      if (err instanceof GmailUnauthorizedError) {
        setApiError(err.message);
        onUnauthorized();
      } else {
        setApiError(err instanceof Error ? err.message : 'تعذر تنفيذ العملية في Gmail.');
      }
    } finally {
      setMutating(false);
    }
  };

  const handleToggleRead = async (msg: GmailMessageDetail) => {
    if (!accessToken) return;
    const nextRead = msg.isUnread;
    try {
      await markGmailMessageRead(accessToken, msg.id, nextRead);
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, isUnread: !nextRead } : m))
      );
      setActiveDetail((prev) => (prev && prev.id === msg.id ? { ...prev, isUnread: !nextRead } : prev));
    } catch (err: unknown) {
      if (err instanceof GmailUnauthorizedError) {
        setApiError(err.message);
        onUnauthorized();
      } else {
        setApiError(err instanceof Error ? err.message : 'تعذر تحديث حالة القراءة.');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="بريد Gmail المتكامل"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#c9a96e]/30 bg-[#111318] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#c9a96e]/35 bg-[#c9a96e]/10 text-[#e4c890]">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <span
                dir="ltr"
                className="inline-block font-serif-latin text-[11px] tracking-[0.16em] text-[#c9a96e]"
              >
                DAR AL-TAJ · GMAIL WORKSPACE
              </span>
              <h2 className="font-display text-2xl font-bold text-[#f3efe6]">
                صندوق بريد Gmail
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!needsAuth && (
              <>
                <span dir="ltr" className="hidden text-xs text-[#b5ad9e] sm:inline">
                  {profile?.emailAddress ?? googleUser?.email}
                </span>
                <button
                  type="button"
                  onClick={() => handleOpenCompose()}
                  className="flex cursor-pointer items-center gap-1.5 rounded-md bg-[#c9a96e] px-3.5 py-2 text-xs font-semibold text-[#111216] transition-colors hover:bg-[#dfc28b]"
                >
                  <PenSquare className="h-3.5 w-3.5" />
                  <span>رسالة جديدة</span>
                </button>
                <button
                  type="button"
                  onClick={() => void loadMailbox()}
                  disabled={loadingList}
                  aria-label="تحديث البريد"
                  className="cursor-pointer rounded-md border border-white/15 p-2 text-[#d6cdbc] hover:border-[#c9a96e]/50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${loadingList ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  aria-label="فصل حساب Gmail"
                  className="flex cursor-pointer items-center gap-1 rounded-md border border-red-400/25 px-2.5 py-2 text-xs text-[#e08c7a] hover:bg-red-500/10"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">خروج</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق Gmail"
              className="cursor-pointer rounded-md p-2 text-[#9b9588] transition-colors hover:bg-white/10 hover:text-[#f3efe6]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        {isCheckingAuth ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-20 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-[#c9a96e]" />
            <p className="mt-3 text-xs text-[#9b9588]">جارٍ التحقق من حالة ربط حساب Google...</p>
          </div>
        ) : needsAuth ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#c9a96e]/35 bg-[#c9a96e]/10 text-[#e4c890]">
              <Mail className="h-7 w-7" />
            </div>
            <h3 className="mt-4 font-display text-3xl font-bold text-[#f3efe6]">
              ربط حساب Gmail الخاص بك
            </h3>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-[#a8a091]">
              سجّل الدخول بحساب Google لعرض رسائلك الفعلية، البحث في استفسارات الساعات، وإرسال
              إيصالات الطلبات أو الردود عبر Gmail مباشرة بعد موافقتك.
            </p>

            <div className="mt-6">
              <GoogleSignInButton
                onClick={() => void onSignIn()}
                disabled={isLoggingIn}
                label={isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
              />
            </div>

            {authNotice && (
              <div className="mt-4 flex max-w-md items-center gap-2 rounded-md border border-[#e07a5f]/35 bg-[#e07a5f]/10 px-3.5 py-2 text-xs text-[#f1a08a]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{authNotice}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="flex min-h-[520px] flex-1 flex-col overflow-hidden">
            {/* Toolbar: Folders + Search */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0d0f14] px-5 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {FOLDER_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = folder === tab.id;
                  const unreadCount =
                    tab.id === 'INBOX' && inboxLabel?.messagesUnread
                      ? inboxLabel.messagesUnread
                      : undefined;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFolder(tab.id)}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs transition-colors ${
                        active
                          ? 'border-[#c9a96e] bg-[#c9a96e]/15 text-[#f5ecd9]'
                          : 'border-white/10 bg-transparent text-[#9b9588] hover:text-[#f3efe6]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{tab.label}</span>
                      {typeof unreadCount === 'number' && unreadCount > 0 && (
                        <span dir="ltr" className="font-mono-num text-[10px] text-[#e4c890]">
                          ({unreadCount})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setSubmittedQuery(searchQuery.trim());
                }}
                className="flex items-center gap-2"
              >
                <label className="relative flex items-center">
                  <Search className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[#8f887b]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث في Gmail..."
                    className="w-48 rounded-md border border-white/12 bg-black/40 py-1.5 pr-8 pl-3 text-xs text-[#f3efe6] placeholder:text-[#787266] focus:border-[#c9a96e] focus:outline-none sm:w-60"
                  />
                </label>
                <button
                  type="submit"
                  className="cursor-pointer rounded-md border border-white/15 px-3 py-1.5 text-xs text-[#d6cdbc] hover:border-[#c9a96e]/50"
                >
                  بحث
                </button>
              </form>
            </div>

            {statusBanner && (
              <div className="flex items-center justify-between gap-2 border-b border-emerald-500/25 bg-emerald-500/10 px-5 py-2 text-xs text-emerald-300">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{statusBanner}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setStatusBanner('')}
                  className="cursor-pointer text-[11px] underline"
                >
                  إخفاء
                </button>
              </div>
            )}

            {apiError && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e07a5f]/30 bg-[#e07a5f]/10 px-5 py-2.5 text-xs text-[#f1a08a]">
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{apiError}</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadMailbox()}
                    className="cursor-pointer rounded border border-[#e07a5f]/40 px-2.5 py-1 text-[11px] hover:bg-white/5"
                  >
                    إعادة المحاولة
                  </button>
                  <button
                    type="button"
                    onClick={() => void onSignIn()}
                    className="cursor-pointer rounded bg-[#c9a96e] px-2.5 py-1 text-[11px] font-semibold text-[#111216]"
                  >
                    إعادة الربط
                  </button>
                </div>
              </div>
            )}

            {/* Main split view */}
            <div className="grid flex-1 grid-cols-1 overflow-hidden md:grid-cols-12">
              {/* Message list */}
              <aside className="atelier-scroll max-h-64 overflow-y-auto border-b border-white/10 bg-[#0d0f14] md:col-span-5 md:max-h-none md:border-b-0 md:border-l">
                {loadingList ? (
                  <div className="space-y-3 p-4">
                    {[0, 1, 2, 3, 4].map((idx) => (
                      <div
                        key={idx}
                        className="h-16 animate-pulse rounded-lg border border-white/8 bg-white/[0.03]"
                      />
                    ))}
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center px-6 py-14 text-center">
                    <Inbox className="h-8 w-8 text-[#8f887b]" />
                    <p className="mt-3 text-sm font-medium text-[#d6cdbc]">
                      لا توجد رسائل في هذا المجلد
                    </p>
                    <p className="mt-1 text-xs text-[#8f887b]">
                      {submittedQuery
                        ? 'جرّب تعديل كلمة البحث أو اختيار مجلد آخر.'
                        : 'صندوقك الحالي فارغ.'}
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const active = selectedId === msg.id;
                    return (
                      <button
                        key={msg.id}
                        type="button"
                        onClick={() => {
                          setComposeOpen(false);
                          setSelectedId(msg.id);
                        }}
                        className={`block w-full cursor-pointer border-b border-white/6 px-4 py-3 text-right transition-colors ${
                          active ? 'bg-[#c9a96e]/12' : 'hover:bg-white/[0.03]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`truncate text-xs ${
                              msg.isUnread
                                ? 'font-bold text-[#f5f0e6]'
                                : 'font-medium text-[#c8c0b2]'
                            }`}
                          >
                            {msg.from}
                          </span>
                          <span className="shrink-0 text-[10px] text-[#8f887b]">{msg.date}</span>
                        </div>
                        <div
                          className={`mt-1 truncate text-xs ${
                            msg.isUnread ? 'font-semibold text-[#e4c890]' : 'text-[#dfd8c8]'
                          }`}
                        >
                          {msg.subject}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-[#8f887b]">
                          {msg.snippet}
                        </div>
                      </button>
                    );
                  })
                )}
              </aside>

              {/* Right pane: Compose OR Reading Pane */}
              <div className="atelier-scroll flex flex-1 flex-col overflow-y-auto p-5 md:col-span-7">
                {composeOpen ? (
                  <form onSubmit={handleRequestSend} className="flex flex-1 flex-col space-y-3">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                      <h3 className="text-sm font-semibold text-[#e4c890]">
                        {composeThreadId ? 'رد عبر Gmail' : 'إنشاء رسالة بريد جديدة'}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setComposeOpen(false)}
                        className="cursor-pointer text-xs text-[#9b9588] hover:text-[#f3efe6]"
                      >
                        إلغاء
                      </button>
                    </div>

                    <label className="block">
                      <span className="mb-1 block text-[11px] text-[#9b9588]">إلى</span>
                      <input
                        type="email"
                        dir="ltr"
                        required
                        value={composeTo}
                        onChange={(e) => setComposeTo(e.target.value)}
                        placeholder="recipient@example.com"
                        className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-left text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-1 block text-[11px] text-[#9b9588]">الموضوع</span>
                      <input
                        type="text"
                        required
                        value={composeSubject}
                        onChange={(e) => setComposeSubject(e.target.value)}
                        placeholder="موضوع الرسالة..."
                        className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                      />
                    </label>

                    <label className="flex flex-1 flex-col">
                      <span className="mb-1 block text-[11px] text-[#9b9588]">نص الرسالة</span>
                      <textarea
                        rows={8}
                        required
                        value={composeBody}
                        onChange={(e) => setComposeBody(e.target.value)}
                        placeholder="اكتب رسالتك هنا..."
                        className="w-full flex-1 rounded-md border border-white/15 bg-black/40 px-3 py-2 text-xs leading-relaxed text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                      />
                    </label>

                    {composeError && (
                      <p className="text-xs text-[#e07a5f]">{composeError}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <button
                        type="button"
                        onClick={handleRequestSaveDraft}
                        className="flex cursor-pointer items-center gap-1.5 rounded-md border border-white/15 px-3.5 py-2 text-xs text-[#d6cdbc] hover:bg-white/5"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>حفظ كمسودة</span>
                      </button>

                      <button
                        type="submit"
                        className="flex cursor-pointer items-center gap-1.5 rounded-md bg-[#c9a96e] px-5 py-2 text-xs font-semibold text-[#111216] hover:bg-[#dfc28b]"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>مراجعة وإرسال</span>
                      </button>
                    </div>
                  </form>
                ) : loadingDetail ? (
                  <div className="space-y-3">
                    <div className="h-6 w-2/3 animate-pulse rounded bg-white/10" />
                    <div className="h-4 w-1/2 animate-pulse rounded bg-white/5" />
                    <div className="h-48 animate-pulse rounded-lg bg-white/[0.03]" />
                  </div>
                ) : activeDetail ? (
                  <div className="flex flex-1 flex-col">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
                      <div className="min-w-0">
                        <h3 className="font-display text-xl font-bold text-[#f3efe6]">
                          {activeDetail.subject}
                        </h3>
                        <p className="mt-1 text-xs text-[#b5ad9e]">
                          من: <span className="text-[#f3efe6]">{activeDetail.from}</span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#8f887b]">{activeDetail.date}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const emailMatch = activeDetail.from.match(/<([^>]+)>/);
                            const replyEmail = emailMatch ? emailMatch[1] : activeDetail.from;
                            handleOpenCompose({
                              to: replyEmail,
                              subject: activeDetail.subject.startsWith('Re:')
                                ? activeDetail.subject
                                : `Re: ${activeDetail.subject}`,
                              body: '',
                              threadId: activeDetail.threadId,
                            });
                          }}
                          className="flex cursor-pointer items-center gap-1 rounded-md border border-[#c9a96e]/40 bg-[#c9a96e]/10 px-2.5 py-1.5 text-xs text-[#e4c890] hover:bg-[#c9a96e]/20"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>رد</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleRead(activeDetail)}
                          className="flex cursor-pointer items-center gap-1 rounded-md border border-white/15 px-2.5 py-1.5 text-xs text-[#d6cdbc] hover:bg-white/5"
                        >
                          <MailOpen className="h-3.5 w-3.5" />
                          <span>{activeDetail.isUnread ? 'تعليم كمقروء' : 'تعليم كغير مقروء'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingConfirm({
                              type: 'trash',
                              messageId: activeDetail.id,
                              subject: activeDetail.subject,
                              from: activeDetail.from,
                            })
                          }
                          aria-label="نقل إلى المحذوفات"
                          className="cursor-pointer rounded-md border border-red-400/25 p-1.5 text-[#e08c7a] hover:bg-red-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 flex-1 whitespace-pre-wrap rounded-lg border border-white/8 bg-black/30 p-4 text-xs leading-loose text-[#e6dfd1]">
                      {activeDetail.bodyText}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                    <Mail className="h-9 w-9 text-[#8f887b]" />
                    <p className="mt-3 text-sm text-[#d6cdbc]">اختر رسالة لعرض محتواها</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Explicit User Confirmation Dialog for Send / Draft / Trash */}
        {pendingConfirm && (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center bg-black/80 p-4"
            role="alertdialog"
            aria-modal="true"
            aria-label="تأكيد العملية في Gmail"
          >
            <div className="w-full max-w-md rounded-xl border border-[#c9a96e]/40 bg-[#14171f] p-5 shadow-2xl">
              <div className="flex items-center gap-2.5 text-[#e4c890]">
                <ShieldAlert className="h-5 w-5 shrink-0" />
                <h4 className="font-display text-lg font-bold text-[#f3efe6]">
                  {pendingConfirm.type === 'send'
                    ? 'تأكيد إرسال البريد عبر Gmail'
                    : pendingConfirm.type === 'draft'
                      ? 'تأكيد حفظ المسودة في Gmail'
                      : 'تأكيد نقل الرسالة للمحذوفات'}
                </h4>
              </div>

              <div className="mt-3 space-y-2 rounded-lg border border-white/10 bg-black/35 p-3 text-xs text-[#d6cdbc]">
                {pendingConfirm.type === 'trash' ? (
                  <>
                    <p>هل أنت متأكد من نقل هذه الرسالة إلى سلة المحذوفات في حساب Gmail؟</p>
                    <p className="text-[#e4c890]">{pendingConfirm.subject}</p>
                    <p className="text-[11px] text-[#9b9588]">{pendingConfirm.from}</p>
                  </>
                ) : (
                  <>
                    <p>
                      <span className="text-[#9b9588]">المستلم: </span>
                      <span dir="ltr" className="text-[#f3efe6]">
                        {pendingConfirm.to || '(بدون مستلم)'}
                      </span>
                    </p>
                    <p>
                      <span className="text-[#9b9588]">الموضوع: </span>
                      <span className="text-[#e4c890]">{pendingConfirm.subject}</span>
                    </p>
                    <p className="line-clamp-3 text-[11px] text-[#a8a091]">
                      {pendingConfirm.body}
                    </p>
                  </>
                )}
              </div>

              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => setPendingConfirm(null)}
                  className="cursor-pointer rounded-md border border-white/15 px-4 py-2 text-xs text-[#d6cdbc] hover:bg-white/5 disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => void handleExecuteConfirmedAction()}
                  className={`cursor-pointer rounded-md px-4 py-2 text-xs font-semibold disabled:opacity-50 ${
                    pendingConfirm.type === 'trash'
                      ? 'bg-[#e07a5f] text-[#111216] hover:bg-[#eb927b]'
                      : 'bg-[#c9a96e] text-[#111216] hover:bg-[#dfc28b]'
                  }`}
                >
                  {mutating
                    ? 'جارٍ التنفيذ...'
                    : pendingConfirm.type === 'send'
                      ? 'تأكيد الإرسال'
                      : pendingConfirm.type === 'draft'
                        ? 'تأكيد الحفظ'
                        : 'تأكيد النقل للمحذوفات'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
