import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSignature,
  Landmark,
  Lock,
  LogOut,
  MessageSquare,
  Package,
  Percent,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Trash2,
} from 'lucide-react';
import { MarketplaceOrder, OrderStatusId, PledgeRecord } from '../types/marketplace';
import {
  buildCommissionLedgerCsv,
  clampCommissionRate,
  formatUsdPrice,
} from '../utils/marketplaceLogic';

interface AdminListingItem {
  id: string;
  brand: string;
  titleAr: string;
  reference: string;
  year: number;
  condition: string;
  conditionGradeAr: string;
  priceUsd: number;
  estimatedCommissionUsd?: number;
  sellerNameAr: string;
  sellerPhone: string;
  sellerBankName?: string;
  sellerIbanMasked?: string;
  hasBox: boolean;
  hasPapers: boolean;
  photosCount: number;
  createdAt: string;
}

interface AdminMessageEntry {
  id: string;
  senderRole: 'buyer' | 'seller';
  senderName: string;
  senderPhone?: string;
  body: string;
  createdAt: string;
}

interface AdminThreadItem {
  id: string;
  listingId: string;
  listingTitleAr: string;
  sellerNameAr: string;
  sellerPhone: string;
  buyerName: string;
  buyerPhone?: string;
  updatedAt: string;
  messages: AdminMessageEntry[];
}

interface AdminGatewayItem {
  id: string;
  nameAr: string;
  providerEn: string;
  methodsAr: string;
  configured: boolean;
  mode: 'live' | 'sandbox';
  envKeys: string[];
  webhookPath?: string;
  signupUrl: string;
  requirementsAr: string[];
}

interface AdminOverviewData {
  commissionRatePct: number;
  totals: {
    totalOrders: number;
    grossSalesUsd: number;
    totalCommissionUsd: number;
    totalSellerPayoutUsd: number;
    pendingCount: number;
    completedCount: number;
    totalListings: number;
    totalThreads: number;
    totalPledges: number;
  };
  orders: MarketplaceOrder[];
  listings: AdminListingItem[];
  threads: AdminThreadItem[];
  pledges: PledgeRecord[];
  gateways: AdminGatewayItem[];
  bankWire: {
    configured: boolean;
    bankName: string;
    beneficiary: string;
    iban: string;
    formattedIban?: string;
    maskedIban?: string;
    swift: string;
  };
}

interface AdminPageProps {
  onBackToStore: () => void;
  onCommissionChanged: (nextRate: number) => void;
  onDeleteListingLocally: (id: string) => void;
}

type AdminTabId = 'orders' | 'listings' | 'messages' | 'pledges' | 'commission' | 'gateways';

const PRESET_RATES = [1.5, 2.5, 5, 7.5, 10];

const ORDER_STATUS_OPTIONS: { id: OrderStatusId; label: string }[] = [
  { id: 'paid-sandbox', label: 'تم الدفع (تجريبي)' },
  { id: 'pending-wire', label: 'بانتظار التحويل' },
  { id: 'pending-cod', label: 'دفع عند الاستلام' },
  { id: 'authenticated', label: 'قيد التجهيز' },
  { id: 'shipped', label: 'تم الشحن' },
  { id: 'completed', label: 'مكتمل' },
  { id: 'cancelled', label: 'ملغي' },
];

export function AdminPage({
  onBackToStore,
  onCommissionChanged,
  onDeleteListingLocally,
}: AdminPageProps) {
  // Held strictly in React memory — never persisted to localStorage or sessionStorage
  const [token, setToken] = useState<string | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTabId>('orders');

  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatusId>('all');
  const [statusSavingOrder, setStatusSavingOrder] = useState<string | null>(null);

  const [draftRate, setDraftRate] = useState('2.5');
  const [rateSaving, setRateSaving] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedWebhook, setCopiedWebhook] = useState<string | null>(null);
  const [commissionIbanVisible, setCommissionIbanVisible] = useState(false);
  const [copiedCommissionIban, setCopiedCommissionIban] = useState(false);

  const flashFeedback = useCallback((msg: string) => {
    setFeedbackMsg(msg);
    setErrorMsg('');
    window.setTimeout(() => setFeedbackMsg(''), 3000);
  }, []);

  useEffect(() => {
    fetch('/api/admin/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && data.configured === false && data.claimed === false) {
          setNeedsSetup(true);
        } else {
          setNeedsSetup(false);
        }
      })
      .catch(() => {
        setNeedsSetup(false);
      })
      .finally(() => setStatusLoading(false));
  }, []);

  const fetchOverview = useCallback(async (authToken: string) => {
    setLoadingOverview(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        setToken(null);
        setOverview(null);
        setAuthError('انتهت صلاحية الجلسة. يرجى إعادة تسجيل الدخول.');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تحميل بيانات المراقبة.');
      }
      setOverview(data as AdminOverviewData);
      setDraftRate(String(data.commissionRatePct));
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر الاتصال بالخادم.');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      fetchOverview(token);
    }
  }, [token, fetchOverview]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    if (needsSetup) {
      if (password.trim().length < 8) {
        setAuthError('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('كلمتا المرور غير متطابقتين.');
        return;
      }
    } else if (!password.trim()) {
      setAuthError('يرجى إدخال كلمة المرور.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: password.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تسجيل الدخول.');
      }
      setPassword('');
      setConfirmPassword('');
      setNeedsSetup(false);
      setToken(data.token);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'حدث خطأ أثناء التحقق.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    setToken(null);
    setOverview(null);
    setPassword('');
    setConfirmPassword('');
  };

  const handleOrderStatusChange = async (orderNumber: string, nextStatus: OrderStatusId) => {
    if (!token) return;
    setStatusSavingOrder(orderNumber);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderNumber)}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تحديث حالة الطلب.');
      }
      flashFeedback(`تم تحديث حالة الطلب #${orderNumber}`);
      await fetchOverview(token);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحديث حالة الطلب.');
    } finally {
      setStatusSavingOrder(null);
    }
  };

  const handleDeleteListing = async (id: string) => {
    if (!token) return;
    setErrorMsg('');
    try {
      const res = await fetch(`/api/admin/listings/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'تعذر حذف العرض.');
      }
      onDeleteListingLocally(id);
      flashFeedback('تم حذف العرض من المتجر والسجل.');
      await fetchOverview(token);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حذف العرض.');
    }
  };

  const handleApplyCommissionRate = async (nextRate: number) => {
    if (!token) return;
    setErrorMsg('');
    if (!Number.isFinite(nextRate) || nextRate < 0 || nextRate > 25) {
      setErrorMsg('يرجى إدخال نسبة عمولة صحيحة بين 0% و 25%.');
      return;
    }
    const clean = clampCommissionRate(nextRate);
    setRateSaving(true);
    try {
      const res = await fetch('/api/platform/commission', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ commissionRatePct: clean }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر حفظ نسبة العمولة.');
      }
      const saved = clampCommissionRate(data.commissionRatePct);
      setDraftRate(String(saved));
      onCommissionChanged(saved);
      flashFeedback(`تم حفظ نسبة العمولة الجديدة: ${saved}%`);
      await fetchOverview(token);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ نسبة العمولة.');
    } finally {
      setRateSaving(false);
    }
  };

  const handleExportCsv = () => {
    if (!overview) return;
    const csv = buildCommissionLedgerCsv(overview.orders);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dar-altaj-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyWebhook = (path: string) => {
    const fullUrl = `${window.location.origin}${path}`;
    try {
      navigator.clipboard?.writeText(fullUrl);
      setCopiedWebhook(path);
      window.setTimeout(() => setCopiedWebhook(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const filteredOrders = useMemo(() => {
    const list = overview?.orders ?? [];
    const q = orderSearch.trim().toLowerCase();
    return list.filter((order) => {
      if (orderStatusFilter !== 'all' && order.status !== orderStatusFilter) return false;
      if (!q) return true;
      return (
        order.orderNumber.toLowerCase().includes(q) ||
        order.customerName.toLowerCase().includes(q) ||
        order.phone.toLowerCase().includes(q) ||
        order.city.toLowerCase().includes(q)
      );
    });
  }, [overview?.orders, orderSearch, orderStatusFilter]);

  if (!token) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#090a0d] px-4 py-12 text-[#f3efe6]">
        <div className="w-full max-w-md rounded-xl border border-[#c9a96e]/30 bg-[#111318] p-7 shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-4">
            <span dir="ltr" className="font-serif-latin text-lg tracking-[0.2em] text-[#f3efe6]">
              DAR AL-TAJ
            </span>
            <Lock className="h-4 w-4 text-[#c9a96e]" />
          </div>

          {statusLoading ? (
            <div className="py-10 text-center text-xs text-[#9b9588]">جارٍ التحقق من الحالة...</div>
          ) : (
            <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#f3efe6]">
                  {needsSetup ? 'إعداد كلمة مرور لوحة الإدارة' : 'تسجيل دخول المالك'}
                </h1>
                <p className="mt-1.5 text-xs leading-relaxed text-[#9b9588]">
                  {needsSetup
                    ? 'اختر كلمة مرور قوية (8 أحرف على الأقل) لحماية صفحة مراقبة الطلبات وبوابات الدفع. يمكن أيضاً تعيين ADMIN_PASSCODE من إعدادات الأسرار.'
                    : 'أدخل كلمة المرور للوصول إلى مراقبة الطلبات والبيع والشراء وبوابات الدفع.'}
                </p>
              </div>

              <label className="block">
                <span className="mb-1.5 block text-xs text-[#c9a96e]">كلمة المرور</span>
                <input
                  type="password"
                  dir="ltr"
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full rounded-md border border-white/15 bg-black/45 px-3.5 py-2.5 text-left text-sm text-[#f3efe6] placeholder:text-[#5c574f] focus:border-[#c9a96e] focus:outline-none"
                />
              </label>

              {needsSetup && (
                <label className="block">
                  <span className="mb-1.5 block text-xs text-[#c9a96e]">تأكيد كلمة المرور</span>
                  <input
                    type="password"
                    dir="ltr"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    className="w-full rounded-md border border-white/15 bg-black/45 px-3.5 py-2.5 text-left text-sm text-[#f3efe6] placeholder:text-[#5c574f] focus:border-[#c9a96e] focus:outline-none"
                  />
                </label>
              )}

              {authError && (
                <p className="rounded-md border border-[#e07a5f]/35 bg-[#e07a5f]/10 px-3 py-2 text-xs text-[#f0a28f]">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full cursor-pointer rounded-md bg-[#c9a96e] py-2.5 text-sm font-semibold text-[#111216] transition-colors hover:bg-[#dfc28b] disabled:opacity-60"
              >
                {authSubmitting
                  ? 'جارٍ التحقق...'
                  : needsSetup
                    ? 'حفظ كلمة المرور والدخول'
                    : 'دخول'}
              </button>

              <button
                type="button"
                onClick={onBackToStore}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-white/12 py-2 text-xs text-[#a69f92] transition-colors hover:text-[#f3efe6]"
              >
                <ArrowRight className="h-3.5 w-3.5" />
                <span>العودة إلى المتجر</span>
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const totals = overview?.totals ?? {
    totalOrders: 0,
    grossSalesUsd: 0,
    totalCommissionUsd: 0,
    totalSellerPayoutUsd: 0,
    pendingCount: 0,
    completedCount: 0,
    totalListings: 0,
    totalThreads: 0,
    totalPledges: 0,
  };

  const tabs: { id: AdminTabId; label: string; icon: typeof Package; count?: number }[] = [
    { id: 'orders', label: 'الطلبات والمبيعات', icon: Package, count: totals.totalOrders },
    { id: 'listings', label: 'العروض والبيع', icon: Store, count: totals.totalListings },
    { id: 'messages', label: 'المحادثات', icon: MessageSquare, count: totals.totalThreads },
    { id: 'pledges', label: 'التعهدات', icon: FileSignature, count: totals.totalPledges },
    { id: 'commission', label: 'نسبة العمولة', icon: Percent },
    { id: 'gateways', label: 'بوابات الدفع والتعاقد', icon: CreditCard },
  ];

  return (
    <div className="min-h-screen bg-[#0b0c0f] text-[#f3efe6]">
      <header className="sticky top-0 z-30 border-b border-[#c9a96e]/20 bg-[#0a0b0e]">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 md:px-8">
          <div className="flex items-center gap-3">
            <span dir="ltr" className="font-serif-latin text-lg tracking-[0.18em] text-[#f3efe6]">
              DAR AL-TAJ
            </span>
            <span className="hidden rounded border border-[#c9a96e]/35 bg-[#c9a96e]/10 px-2.5 py-0.5 text-[11px] text-[#e4c890] sm:inline-block">
              إدارة المنصة ومراقبة العمليات
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchOverview(token)}
              disabled={loadingOverview}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-white/12 px-3 py-1.5 text-xs text-[#d6cdbc] hover:border-[#c9a96e]/50 hover:text-[#f3efe6] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">تحديث</span>
            </button>
            <button
              type="button"
              onClick={onBackToStore}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-white/12 px-3 py-1.5 text-xs text-[#d6cdbc] hover:border-[#c9a96e]/50 hover:text-[#f3efe6]"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">المتجر</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-[#e07a5f]/35 bg-[#e07a5f]/10 px-3 py-1.5 text-xs text-[#f0a28f] hover:bg-[#e07a5f]/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">خروج</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 md:px-8">
        {/* Status messages */}
        {feedbackMsg && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedbackMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="mb-4 rounded-lg border border-[#e07a5f]/40 bg-[#e07a5f]/10 px-4 py-2.5 text-xs text-[#f0a28f]">
            {errorMsg}
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-white/10 bg-[#13151b] p-4">
            <div className="text-[11px] text-[#9b9588]">إجمالي المبيعات</div>
            <div dir="ltr" className="mt-1.5 text-right font-mono-num text-lg font-semibold text-[#f3efe6]">
              {formatUsdPrice(totals.grossSalesUsd)}
            </div>
          </div>
          <div className="rounded-lg border border-[#c9a96e]/35 bg-[#c9a96e]/10 p-4">
            <div className="text-[11px] text-[#e4c890]">أرباح المنصة (حساب العمولة)</div>
            <div dir="ltr" className="mt-1.5 text-right font-mono-num text-lg font-semibold text-[#f5ecd9]">
              {formatUsdPrice(totals.totalCommissionUsd)}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#13151b] p-4">
            <div className="text-[11px] text-[#9b9588]">مستحقات البائعين (حسابات البائعين)</div>
            <div dir="ltr" className="mt-1.5 text-right font-mono-num text-lg font-semibold text-[#d6cdbc]">
              {formatUsdPrice(totals.totalSellerPayoutUsd)}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#13151b] p-4">
            <div className="text-[11px] text-[#9b9588]">الطلبات الكلية</div>
            <div dir="ltr" className="mt-1.5 text-right font-mono-num text-lg font-semibold text-[#f3efe6]">
              {totals.totalOrders}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#13151b] p-4">
            <div className="text-[11px] text-[#9b9588]">طلبات معلقة</div>
            <div dir="ltr" className="mt-1.5 text-right font-mono-num text-lg font-semibold text-[#e4c890]">
              {totals.pendingCount}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#13151b] p-4">
            <div className="text-[11px] text-[#9b9588]">نسبة العمولة</div>
            <div dir="ltr" className="mt-1.5 text-right font-mono-num text-lg font-semibold text-[#e4c890]">
              {overview?.commissionRatePct ?? 2.5}%
            </div>
          </div>
        </section>

        {/* Tabs */}
        <nav className="mt-7 flex items-center gap-2 overflow-x-auto border-b border-white/10 pb-3 atelier-scroll">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border px-3.5 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[#c9a96e] bg-[#c9a96e] text-[#111216]'
                    : 'border-white/12 bg-white/[0.02] text-[#b5ad9e] hover:border-[#c9a96e]/40 hover:text-[#f3efe6]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span dir="ltr" className="font-mono-num text-[11px] opacity-85">
                    ({tab.count})
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Active Tab Content */}
        <section className="mt-6">
          {activeTab === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="relative flex items-center">
                    <Search className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-[#8f887b]" />
                    <input
                      type="search"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="بحث برقم الطلب أو الاسم أو الجوال..."
                      className="w-64 rounded-md border border-white/12 bg-black/40 py-1.5 pr-9 pl-3 text-xs text-[#f3efe6] placeholder:text-[#787266] focus:border-[#c9a96e] focus:outline-none"
                    />
                  </label>
                  <select
                    value={orderStatusFilter}
                    onChange={(e) => setOrderStatusFilter(e.target.value as 'all' | OrderStatusId)}
                    className="rounded-md border border-white/12 bg-[#14161c] px-3 py-1.5 text-xs text-[#e3d9c6] focus:border-[#c9a96e] focus:outline-none"
                  >
                    <option value="all">كل الحالات</option>
                    {ORDER_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {overview && overview.orders.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="flex cursor-pointer items-center gap-1.5 rounded-md border border-white/15 px-3 py-1.5 text-xs text-[#d6cdbc] hover:border-[#c9a96e]/50 hover:text-[#f3efe6]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>تصدير CSV</span>
                  </button>
                )}
              </div>

              {filteredOrders.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#13151b] py-12 text-center text-xs text-[#9b9588]">
                  لا توجد طلبات مسجلة حالياً مطابقة للبحث.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#13151b]">
                  <table className="w-full min-w-[980px] text-right text-xs">
                    <thead className="border-b border-white/10 bg-white/[0.03] text-[#9b9588]">
                      <tr>
                        <th className="px-4 py-3 font-medium">الطلب</th>
                        <th className="px-4 py-3 font-medium">المشتري</th>
                        <th className="px-4 py-3 font-medium">القطع</th>
                        <th className="px-4 py-3 font-medium">الإجمالي</th>
                        <th className="px-4 py-3 font-medium text-[#e4c890]">عمولة المنصة</th>
                        <th className="px-4 py-3 font-medium text-emerald-300">حساب البائع / الصافي</th>
                        <th className="px-4 py-3 font-medium">الدفع</th>
                        <th className="px-4 py-3 font-medium">الحالة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 text-[#d6cdbc]">
                      {filteredOrders.map((order) => (
                        <tr key={order.orderNumber} className="align-top hover:bg-white/[0.02]">
                          <td className="px-4 py-3">
                            <div dir="ltr" className="text-right font-mono-num font-semibold text-[#f3efe6]">
                              #{order.orderNumber}
                            </div>
                            <div className="mt-0.5 text-[10px] text-[#8f887b]">{order.createdAt}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-[#f3efe6]">{order.customerName}</div>
                            <div dir="ltr" className="mt-0.5 text-right font-mono-num text-[10px] text-[#a69f92]">
                              {order.phone}
                            </div>
                            <div className="text-[10px] text-[#8f887b]">{order.city}</div>
                            {(order.buyerBankName || order.buyerIbanMasked) && (
                              <div dir="ltr" className="mt-0.5 text-right font-mono-num text-[10px] text-[#c9a96e]">
                                {[order.buyerBankName, order.buyerIbanMasked].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <ul className="space-y-0.5 text-[11px]">
                              {order.lineItems.map((li, idx) => (
                                <li key={idx}>
                                  {li.titleAr} × {li.quantity}
                                </li>
                              ))}
                            </ul>
                          </td>
                          <td dir="ltr" className="px-4 py-3 text-right font-mono-num font-medium text-[#f3efe6]">
                            {formatUsdPrice(order.totalUsd)}
                          </td>
                          <td className="px-4 py-3">
                            <div dir="ltr" className="text-right font-mono-num font-semibold text-[#e4c890]">
                              {formatUsdPrice(order.platformFeeUsd)}
                            </div>
                            <div dir="ltr" className="mt-0.5 text-right font-mono-num text-[10px] text-[#9b9588]">
                              {order.commissionRatePct}% · {order.commissionAccountMasked || 'SA94 •••• 6208'}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div dir="ltr" className="text-right font-mono-num font-semibold text-emerald-300">
                              {formatUsdPrice(order.sellerPayoutUsd)}
                            </div>
                            {order.sellerBankSummary && (
                              <div className="mt-0.5 max-w-[180px] text-[10px] text-[#9b9588]">
                                {order.sellerBankSummary}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div>{order.paymentLabelAr}</div>
                            <div className="mt-0.5 text-[10px] text-[#8f887b]">
                              {order.paymentMode === 'live' ? 'دفع فعلي' : 'تجريبي'}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={order.status}
                              disabled={statusSavingOrder === order.orderNumber}
                              onChange={(e) =>
                                handleOrderStatusChange(
                                  order.orderNumber,
                                  e.target.value as OrderStatusId
                                )
                              }
                              aria-label={`تحديث حالة الطلب ${order.orderNumber}`}
                              className="rounded-md border border-white/15 bg-[#0c0d11] px-2.5 py-1 text-[11px] text-[#f3efe6] focus:border-[#c9a96e] focus:outline-none disabled:opacity-50"
                            >
                              {ORDER_STATUS_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'listings' && (
            <div className="space-y-3">
              {!overview || overview.listings.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#13151b] py-12 text-center text-xs text-[#9b9588]">
                  لم ينشر البائعون عروض ساعات جديدة في هذه الجلسة بعد.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#13151b]">
                  <table className="w-full min-w-[880px] text-right text-xs">
                    <thead className="border-b border-white/10 bg-white/[0.03] text-[#9b9588]">
                      <tr>
                        <th className="px-4 py-3 font-medium">الساعة</th>
                        <th className="px-4 py-3 font-medium">الحالة</th>
                        <th className="px-4 py-3 font-medium">السعر</th>
                        <th className="px-4 py-3 font-medium text-[#e4c890]">
                          عمولة المنصة ({overview.commissionRatePct}%)
                        </th>
                        <th className="px-4 py-3 font-medium">البائع والحساب البنكي</th>
                        <th className="px-4 py-3 font-medium">الصور</th>
                        <th className="px-4 py-3 font-medium">إجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 text-[#d6cdbc]">
                      {overview.listings.map((item) => {
                        const estComm =
                          item.estimatedCommissionUsd ??
                          Math.round(item.priceUsd * ((overview.commissionRatePct ?? 2.5) / 100));
                        return (
                        <tr key={item.id} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3">
                            <div className="font-medium text-[#f3efe6]">{item.titleAr}</div>
                            <div className="text-[10px] text-[#8f887b]">
                              {item.brand} · {item.reference || '—'} · {item.year}
                            </div>
                          </td>
                          <td className="px-4 py-3">{item.conditionGradeAr}</td>
                          <td dir="ltr" className="px-4 py-3 text-right font-mono-num text-[#e4c890]">
                            {formatUsdPrice(item.priceUsd)}
                          </td>
                          <td dir="ltr" className="px-4 py-3 text-right font-mono-num font-semibold text-[#c9a96e]">
                            {formatUsdPrice(estComm)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-[#f3efe6]">{item.sellerNameAr}</div>
                            <div dir="ltr" className="text-right font-mono-num text-[10px] text-[#a69f92]">
                              {item.sellerPhone}
                            </div>
                            {(item.sellerBankName || item.sellerIbanMasked) && (
                              <div dir="ltr" className="text-right font-mono-num text-[10px] text-emerald-300">
                                {[item.sellerBankName, item.sellerIbanMasked].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td dir="ltr" className="px-4 py-3 text-right font-mono-num">
                            {item.photosCount}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => handleDeleteListing(item.id)}
                              className="flex cursor-pointer items-center gap-1 rounded border border-[#e07a5f]/35 px-2.5 py-1 text-[11px] text-[#f0a28f] hover:bg-[#e07a5f]/15"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>حذف</span>
                            </button>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'messages' && (
            <div className="space-y-3">
              {!overview || overview.threads.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#13151b] py-12 text-center text-xs text-[#9b9588]">
                  لا توجد محادثات مسجلة بين البائعين والمشترين بعد.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {overview.threads.map((thread) => (
                    <article
                      key={thread.id}
                      className="rounded-xl border border-white/10 bg-[#13151b] p-4"
                    >
                      <div className="flex items-start justify-between gap-2 border-b border-white/8 pb-3">
                        <div>
                          <h3 className="text-sm font-semibold text-[#f3efe6]">
                            {thread.listingTitleAr}
                          </h3>
                          <p className="mt-0.5 text-[11px] text-[#9b9588]">
                            مشتري: {thread.buyerName}
                            {thread.buyerPhone ? ` (${thread.buyerPhone})` : ''} · بائع:{' '}
                            {thread.sellerNameAr}
                          </p>
                        </div>
                        <span className="shrink-0 text-[10px] text-[#8f887b]">
                          {thread.messages.length} رسالة
                        </span>
                      </div>
                      <div className="mt-3 max-h-48 space-y-2 overflow-y-auto atelier-scroll">
                        {thread.messages.map((m) => (
                          <div
                            key={m.id}
                            className={`rounded-md border px-3 py-2 text-xs ${
                              m.senderRole === 'seller'
                                ? 'border-emerald-400/20 bg-emerald-500/8'
                                : 'border-white/10 bg-white/[0.03]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[10px] text-[#9b9588]">
                              <span className={m.senderRole === 'seller' ? 'text-emerald-300' : 'text-[#e4c890]'}>
                                {m.senderRole === 'seller' ? 'بائع' : 'مشتري'} · {m.senderName}
                              </span>
                              <span>{m.createdAt}</span>
                            </div>
                            <p className="mt-1 text-[#e6dfd1]">{m.body}</p>
                          </div>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'pledges' && (
            <div>
              {!overview || overview.pledges.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#13151b] py-12 text-center text-xs text-[#9b9588]">
                  لا توجد تعهدات موقّعة مسجلة بعد.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#13151b]">
                  <table className="w-full min-w-[700px] text-right text-xs">
                    <thead className="border-b border-white/10 bg-white/[0.03] text-[#9b9588]">
                      <tr>
                        <th className="px-4 py-3 font-medium">رقم التعهد</th>
                        <th className="px-4 py-3 font-medium">المتعهّد</th>
                        <th className="px-4 py-3 font-medium">نوع الوثيقة</th>
                        <th className="px-4 py-3 font-medium">الهوية (مموّهة)</th>
                        <th className="px-4 py-3 font-medium">الجوال (مموّه)</th>
                        <th className="px-4 py-3 font-medium text-[#e4c890]">النسبة</th>
                        <th className="px-4 py-3 font-medium">التاريخ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 text-[#d6cdbc]">
                      {overview.pledges.map((pledge) => (
                        <tr key={pledge.pledgeNumber} className="hover:bg-white/[0.02]">
                          <td dir="ltr" className="px-4 py-3 text-right font-mono-num font-semibold text-[#e4c890]">
                            #{pledge.pledgeNumber}
                          </td>
                          <td className="px-4 py-3 text-[#f3efe6]">{pledge.fullName}</td>
                          <td className="px-4 py-3 text-[#b5ad9e]">{pledge.idTypeLabelAr}</td>
                          <td dir="ltr" className="px-4 py-3 text-right font-mono-num text-[#f3efe6]">
                            {pledge.maskedId}
                          </td>
                          <td dir="ltr" className="px-4 py-3 text-right font-mono-num text-[#b5ad9e]">
                            {pledge.maskedPhone || '—'}
                          </td>
                          <td dir="ltr" className="px-4 py-3 text-right font-mono-num font-semibold text-[#e4c890]">
                            {pledge.commissionRatePct}%
                          </td>
                          <td className="px-4 py-3 text-[#a69f92]">{pledge.signedAt}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'commission' && (
            <div className="max-w-2xl rounded-xl border border-white/10 bg-[#13151b] p-6">
              <div className="flex items-center gap-2">
                <Percent className="h-4 w-4 text-[#c9a96e]" />
                <h2 className="text-base font-semibold text-[#f3efe6]">
                  تعديل نسبة عمولة المنصة الحالية:{' '}
                  <span dir="ltr" className="font-mono-num text-[#e4c890]">
                    {overview?.commissionRatePct ?? 2.5}%
                  </span>
                </h2>
              </div>
              <p className="mt-1.5 text-xs text-[#9b9588]">
                تُطبّق النسبة الجديدة تلقائياً على جميع العمليات الجديدة والتعهدات الموقّعة بعدها. النطاق المسموح: 0% – 25%.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                {PRESET_RATES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={rateSaving}
                    onClick={() => handleApplyCommissionRate(preset)}
                    dir="ltr"
                    className={`cursor-pointer rounded-md border px-4 py-2 font-mono-num text-xs transition-colors disabled:opacity-50 ${
                      (overview?.commissionRatePct ?? 2.5) === preset
                        ? 'border-[#c9a96e] bg-[#c9a96e] font-semibold text-[#111216]'
                        : 'border-white/12 bg-white/[0.03] text-[#d6cdbc] hover:border-[#c9a96e]/50'
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleApplyCommissionRate(Number(draftRate));
                }}
                className="mt-5 flex items-center gap-2"
              >
                <input
                  type="number"
                  dir="ltr"
                  step="0.5"
                  min={0}
                  max={25}
                  value={draftRate}
                  onChange={(e) => setDraftRate(e.target.value)}
                  className="w-28 rounded-md border border-white/15 bg-black/45 px-3 py-2 text-center font-mono-num text-sm text-[#f3efe6] focus:border-[#c9a96e] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={rateSaving}
                  className="cursor-pointer rounded-md bg-[#c9a96e] px-5 py-2 text-xs font-semibold text-[#111216] hover:bg-[#dfc28b] disabled:opacity-60"
                >
                  {rateSaving ? 'جارٍ الحفظ...' : 'حفظ النسبة'}
                </button>
              </form>

              {overview?.bankWire && (
                <div className="mt-6 rounded-xl border border-[#c9a96e]/25 bg-[#0e1015] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#e4c890]">
                      <Landmark className="h-4 w-4 text-[#c9a96e]" />
                      <span>الحساب البنكي للمنصة (لتحصيل العمولة فقط — منفصل عن حسابات البائعين والمشترين)</span>
                    </div>
                    <span className="text-[10px] text-[#9b9588]">مخفي افتراضياً</span>
                  </div>
                  <div className="mt-3 space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#9b9588]">البنك</span>
                      <span dir="ltr" className="text-[#f3efe6]">{overview.bankWire.bankName}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-black/45 px-3 py-2">
                      <span className="text-[#9b9588]">IBAN</span>
                      <div className="flex items-center gap-2">
                        <span dir="ltr" className="font-mono-num text-[#e4c890]">
                          {commissionIbanVisible
                            ? overview.bankWire.formattedIban || overview.bankWire.iban
                            : overview.bankWire.maskedIban || 'SA94 •••• •••• •••• •••• 6208'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setCommissionIbanVisible((v) => !v)}
                          aria-label={commissionIbanVisible ? 'إخفاء رقم الآيبان' : 'إظهار رقم الآيبان'}
                          className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/15 px-2 py-0.5 text-[10px] text-[#d6cdbc] hover:border-[#c9a96e]/50 hover:text-[#f3efe6]"
                        >
                          {commissionIbanVisible ? (
                            <>
                              <EyeOff className="h-3 w-3" />
                              <span>إخفاء</span>
                            </>
                          ) : (
                            <>
                              <Eye className="h-3 w-3" />
                              <span>إظهار</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(overview.bankWire.iban).then(() => {
                              setCopiedCommissionIban(true);
                              window.setTimeout(() => setCopiedCommissionIban(false), 1800);
                            });
                          }}
                          aria-label="نسخ رقم الآيبان"
                          className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#c9a96e]/35 bg-[#c9a96e]/10 px-2 py-0.5 text-[10px] text-[#e4c890] hover:bg-[#c9a96e]/20"
                        >
                          {copiedCommissionIban ? (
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
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'gateways' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#c9a96e]/30 bg-[#c9a96e]/8 p-5">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#c9a96e]" />
                  <div>
                    <h2 className="text-sm font-semibold text-[#f3efe6]">
                      تفعيل بوابات الدفع الفعلية والتعاقد مع المزودين
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#cfc6b5]">
                      الخادم جاهز للربط المباشر مع بوابات الدفع الحقيقية عبر مفاتيح البيئة (Secrets) دون تخزين أي مفاتيح في الواجهة الأمامية. بمجرد التعاقد مع المزود وإضافة المفاتيح المطلوبة في إعدادات الأسرار، تتحول البوابة تلقائياً من الوضع التجريبي إلى الدفع الفعلي.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {(overview?.gateways ?? []).map((gw) => (
                  <article
                    key={gw.id}
                    className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#13151b] p-5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-semibold text-[#f3efe6]">{gw.nameAr}</h3>
                            <span dir="ltr" className="font-mono-num text-[11px] text-[#9b9588]">
                              {gw.providerEn}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#9b9588]">{gw.methodsAr}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-medium ${
                            gw.configured
                              ? 'border-emerald-400/35 bg-emerald-500/12 text-emerald-300'
                              : 'border-[#c9a96e]/35 bg-[#c9a96e]/10 text-[#e4c890]'
                          }`}
                        >
                          {gw.configured ? 'متصل فعلياً' : 'بانتظار المفاتيح'}
                        </span>
                      </div>

                      <div className="mt-4">
                        <div className="text-[11px] font-medium text-[#c9a96e]">
                          متغيرات الأسرار المطلوبة:
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5" dir="ltr">
                          {gw.envKeys.map((key) => (
                            <code
                              key={key}
                              className="rounded border border-white/10 bg-black/45 px-2 py-0.5 font-mono-num text-[10px] text-[#d6cdbc]"
                            >
                              {key}
                            </code>
                          ))}
                        </div>
                      </div>

                      {gw.webhookPath && (
                        <div className="mt-3">
                          <div className="text-[11px] font-medium text-[#9b9588]">
                            رابط Webhook للمزود:
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2 rounded border border-white/10 bg-black/45 px-2.5 py-1.5">
                            <code dir="ltr" className="truncate font-mono-num text-[10px] text-[#e4c890]">
                              {`${window.location.origin}${gw.webhookPath}`}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopyWebhook(gw.webhookPath!)}
                              className="shrink-0 cursor-pointer text-[#a69f92] hover:text-[#f3efe6]"
                              aria-label="نسخ رابط Webhook"
                            >
                              {copiedWebhook === gw.webhookPath ? (
                                <Check className="h-3.5 w-3.5 text-emerald-300" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="mt-3">
                        <div className="text-[11px] font-medium text-[#9b9588]">
                          متطلبات التعاقد الأساسية:
                        </div>
                        <ul className="mt-1 space-y-1 text-[11px] text-[#cfc6b5]">
                          {gw.requirementsAr.map((req) => (
                            <li key={req} className="flex items-start gap-1.5">
                              <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-[#c9a96e]" />
                              <span>{req}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="mt-4 border-t border-white/8 pt-3">
                      <a
                        href={gw.signupUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#e4c890] hover:underline"
                      >
                        <span>فتح بوابة تسجيل التاجر ({gw.providerEn})</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
