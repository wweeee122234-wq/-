import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Edit3,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  UserCircle2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ContactItem,
  ContactMutationInput,
  ContactsUnauthorizedError,
  createGoogleContact,
  deleteGoogleContact,
  fetchMyGoogleProfile,
  listGoogleContacts,
  listOtherGoogleContacts,
  MyGoogleProfile,
  searchGoogleDirectory,
  updateGoogleContact,
} from '../services/contactsApi';
import { buildTelHref, formatPhoneForWhatsApp } from '../utils/marketplaceLogic';
import { GoogleSignInButton } from './GoogleSignInButton';

interface ContactsModalProps {
  open: boolean;
  isCheckingAuth: boolean;
  needsAuth: boolean;
  googleUser: User | null;
  accessToken: string | null;
  isLoggingIn: boolean;
  authNotice: string | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onUnauthorized: () => void;
  onComposeEmail: (email: string, name?: string) => void;
  onClose: () => void;
}

type ContactsTabId = 'connections' | 'other' | 'directory' | 'profile';

const TABS: { id: ContactsTabId; label: string; icon: typeof Users }[] = [
  { id: 'connections', label: 'جهات الاتصال', icon: Users },
  { id: 'other', label: 'جهات أخرى', icon: UserCircle2 },
  { id: 'directory', label: 'دليل المؤسسة', icon: Building2 },
  { id: 'profile', label: 'ملفي الشخصي', icon: Phone },
];

type PendingMutation =
  | {
      type: 'create';
      input: ContactMutationInput;
    }
  | {
      type: 'update';
      resourceName: string;
      etag?: string;
      originalName: string;
      input: ContactMutationInput;
    }
  | {
      type: 'delete';
      resourceName: string;
      displayName: string;
    };

export function ContactsModal({
  open,
  isCheckingAuth,
  needsAuth,
  googleUser,
  accessToken,
  isLoggingIn,
  authNotice,
  onSignIn,
  onSignOut,
  onUnauthorized,
  onComposeEmail,
  onClose,
}: ContactsModalProps) {
  const [activeTab, setActiveTab] = useState<ContactsTabId>('connections');
  const [searchQuery, setSearchQuery] = useState('');
  const [directoryQuery, setDirectoryQuery] = useState('');
  const [directoryNote, setDirectoryNote] = useState('');

  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [otherContacts, setOtherContacts] = useState<ContactItem[]>([]);
  const [directoryItems, setDirectoryItems] = useState<ContactItem[]>([]);
  const [myProfile, setMyProfile] = useState<MyGoogleProfile | null>(null);
  const [selectedResource, setSelectedResource] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [statusBanner, setStatusBanner] = useState('');

  // Create / Edit Form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<ContactItem | null>(null);
  const [givenName, setGivenName] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [formError, setFormError] = useState('');

  // Mandatory explicit confirmation state before any create / update / delete
  const [pendingMutation, setPendingMutation] = useState<PendingMutation | null>(null);
  const [mutating, setMutating] = useState(false);

  const loadActiveTabData = useCallback(async () => {
    if (!accessToken || needsAuth) return;
    setLoading(true);
    setApiError('');
    setDirectoryNote('');
    try {
      if (activeTab === 'connections') {
        const list = await listGoogleContacts(accessToken, 100);
        setContacts(list);
        setSelectedResource((prev) =>
          list.some((c) => c.resourceName === prev) ? prev : list[0]?.resourceName ?? null
        );
      } else if (activeTab === 'other') {
        const list = await listOtherGoogleContacts(accessToken, 50);
        setOtherContacts(list);
        setSelectedResource((prev) =>
          list.some((c) => c.resourceName === prev) ? prev : list[0]?.resourceName ?? null
        );
      } else if (activeTab === 'profile') {
        const profile = await fetchMyGoogleProfile(accessToken);
        setMyProfile(profile);
      } else if (activeTab === 'directory') {
        if (directoryQuery.trim()) {
          const result = await searchGoogleDirectory(accessToken, directoryQuery);
          setDirectoryItems(result.items);
          setDirectoryNote(result.note ?? '');
          setSelectedResource(result.items[0]?.resourceName ?? null);
        } else {
          setDirectoryItems([]);
          setSelectedResource(null);
        }
      }
    } catch (err: unknown) {
      if (err instanceof ContactsUnauthorizedError) {
        setApiError(err.message);
        onUnauthorized();
      } else {
        setApiError(err instanceof Error ? err.message : 'تعذر تحميل بيانات جهات الاتصال.');
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, activeTab, directoryQuery, needsAuth, onUnauthorized]);

  useEffect(() => {
    if (!open || needsAuth || !accessToken) return;
    if (activeTab !== 'directory') {
      void loadActiveTabData();
    }
  }, [open, needsAuth, accessToken, activeTab, loadActiveTabData]);

  useEffect(() => {
    if (!open) {
      setFormOpen(false);
      setEditingContact(null);
      setPendingMutation(null);
      setFormError('');
      setStatusBanner('');
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingMutation) {
          setPendingMutation(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose, pendingMutation]);

  const currentList = useMemo(() => {
    const base =
      activeTab === 'connections'
        ? contacts
        : activeTab === 'other'
          ? otherContacts
          : activeTab === 'directory'
            ? directoryItems
            : [];
    const q = searchQuery.trim().toLowerCase();
    if (!q || activeTab === 'directory') return base;
    return base.filter((c) => {
      return (
        c.displayName.toLowerCase().includes(q) ||
        c.emails.some((e) => e.toLowerCase().includes(q)) ||
        c.phones.some((p) => p.toLowerCase().includes(q)) ||
        (c.organization ?? '').toLowerCase().includes(q)
      );
    });
  }, [activeTab, contacts, directoryItems, otherContacts, searchQuery]);

  const selectedContact = useMemo(
    () => currentList.find((c) => c.resourceName === selectedResource) ?? null,
    [currentList, selectedResource]
  );

  if (!open) return null;

  const openCreateForm = () => {
    setEditingContact(null);
    setGivenName('');
    setFamilyName('');
    setEmail('');
    setPhone('');
    setOrganization('');
    setJobTitle('');
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (contact: ContactItem) => {
    setEditingContact(contact);
    setGivenName(contact.givenName || contact.displayName);
    setFamilyName(contact.familyName ?? '');
    setEmail(contact.emails[0] ?? '');
    setPhone(contact.phones[0] ?? '');
    setOrganization(contact.organization ?? '');
    setJobTitle(contact.jobTitle ?? '');
    setFormError('');
    setFormOpen(true);
  };

  const handleRequestSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!givenName.trim()) {
      setFormError('الاسم الأول مطلوب.');
      return;
    }
    setFormError('');
    const input: ContactMutationInput = {
      givenName: givenName.trim(),
      familyName: familyName.trim() || undefined,
      email: email.trim() || undefined,
      phone: phone.trim() || undefined,
      organization: organization.trim() || undefined,
      jobTitle: jobTitle.trim() || undefined,
    };
    if (editingContact) {
      setPendingMutation({
        type: 'update',
        resourceName: editingContact.resourceName,
        etag: editingContact.etag,
        originalName: editingContact.displayName,
        input,
      });
    } else {
      setPendingMutation({ type: 'create', input });
    }
  };

  const handleConfirmMutation = async () => {
    if (!pendingMutation || !accessToken) return;
    setMutating(true);
    setApiError('');
    setStatusBanner('');
    try {
      if (pendingMutation.type === 'create') {
        const created = await createGoogleContact(accessToken, pendingMutation.input);
        setContacts((prev) => [created, ...prev]);
        setSelectedResource(created.resourceName);
        setActiveTab('connections');
        setFormOpen(false);
        setStatusBanner(`تمت إضافة جهة الاتصال «${created.displayName}» بنجاح.`);
      } else if (pendingMutation.type === 'update') {
        const updated = await updateGoogleContact(
          accessToken,
          pendingMutation.resourceName,
          pendingMutation.etag,
          pendingMutation.input
        );
        setContacts((prev) =>
          prev.map((c) => (c.resourceName === updated.resourceName ? updated : c))
        );
        setSelectedResource(updated.resourceName);
        setFormOpen(false);
        setEditingContact(null);
        setStatusBanner(`تم تحديث بيانات «${updated.displayName}» بنجاح.`);
      } else if (pendingMutation.type === 'delete') {
        await deleteGoogleContact(accessToken, pendingMutation.resourceName);
        setContacts((prev) => {
          const next = prev.filter((c) => c.resourceName !== pendingMutation.resourceName);
          if (selectedResource === pendingMutation.resourceName) {
            setSelectedResource(next[0]?.resourceName ?? null);
          }
          return next;
        });
        setStatusBanner(`تم حذف جهة الاتصال «${pendingMutation.displayName}».`);
      }
      setPendingMutation(null);
    } catch (err: unknown) {
      setPendingMutation(null);
      if (err instanceof ContactsUnauthorizedError) {
        setApiError(err.message);
        onUnauthorized();
      } else {
        setApiError(err instanceof Error ? err.message : 'تعذر تنفيذ العملية على جهات الاتصال.');
      }
    } finally {
      setMutating(false);
    }
  };

  const handleDirectorySearch = (e: React.FormEvent) => {
    e.preventDefault();
    void loadActiveTabData();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-xs md:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="contacts-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex h-[min(86vh,760px)] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#c9a96e]/35 bg-[#101218] text-[#f3efe6] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#0b0d12] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#c9a96e]/35 bg-[#c9a96e]/10 text-[#e4c890]">
              <Users className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 id="contacts-modal-title" className="text-base font-bold text-[#f5f0e6]">
                جهات اتصال <span dir="ltr">Google Contacts</span>
              </h2>
              <p className="text-[11px] text-[#9b9588]">
                {!needsAuth && googleUser?.email
                  ? googleUser.email
                  : 'استعرض وأدر جهات اتصالك وتواصل عبر واتساب أو Gmail مباشرة'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!needsAuth && accessToken && (
              <>
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[#c9a96e] px-3 py-1.5 text-xs font-semibold text-[#111216] transition-colors hover:bg-[#dec28c]"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">جهة اتصال جديدة</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  aria-label="فصل حساب Google"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/15 px-2.5 py-1.5 text-[11px] text-[#c6beb0] hover:border-rose-400/40 hover:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">خروج</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق نافذة جهات الاتصال"
              className="cursor-pointer rounded-md p-1.5 text-[#9b9588] hover:bg-white/5 hover:text-[#f3efe6]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {isCheckingAuth ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-xs text-[#9b9588]">
            <Loader2 className="h-6 w-6 animate-spin text-[#c9a96e]" />
            <span>جارٍ التحقق من جلسة Google...</span>
          </div>
        ) : needsAuth || !accessToken ? (
          /* Signed-out Connect Screen (No mock/seed data!) */
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#c9a96e]/35 bg-[#c9a96e]/10 text-[#e4c890]">
              <Users className="h-8 w-8" />
            </div>
            <h3 className="mt-5 font-display text-2xl font-bold text-[#f5f0e6]">
              ربط جهات اتصال Google
            </h3>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-[#a8a091]">
              يتيح لك ربط <span dir="ltr">Google Contacts</span> عرض جهات اتصالك وجهات الاتصال الأخرى ودليل المؤسسة وملفك الشخصي، بالإضافة إلى إضافة أو تعديل أو حذف جهات الاتصال والتواصل السريع معهم عبر واتساب أو Gmail.
            </p>
            {authNotice && (
              <div className="mt-4 flex max-w-md items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{authNotice}</span>
              </div>
            )}
            <div className="mt-6">
              <GoogleSignInButton onClick={() => void onSignIn()} disabled={isLoggingIn} />
            </div>
            <p className="mt-4 text-[11px] text-[#7d776b]">
              يُحفظ رمز الوصول في الذاكرة المؤقتة للجلسة فقط ولا يُخزَّن في المتصفح.
            </p>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Tabs & Search bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0d0f15] px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5" role="tablist">
                {TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setActiveTab(tab.id);
                        setFormOpen(false);
                        setApiError('');
                      }}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#c9a96e]/50 bg-[#c9a96e]/15 text-[#f3efe6]'
                          : 'border-transparent text-[#9b9588] hover:bg-white/5 hover:text-[#e6dfd1]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 text-[#c9a96e]" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                {activeTab === 'directory' ? (
                  <form onSubmit={handleDirectorySearch} className="flex items-center gap-1.5">
                    <input
                      type="search"
                      value={directoryQuery}
                      onChange={(e) => setDirectoryQuery(e.target.value)}
                      placeholder="ابحث في دليل المؤسسة..."
                      className="w-48 rounded-md border border-white/15 bg-black/40 px-3 py-1.5 text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="بحث في دليل المؤسسة"
                      className="cursor-pointer rounded-md border border-[#c9a96e]/40 bg-[#c9a96e]/15 p-1.5 text-[#e4c890] hover:bg-[#c9a96e]/25"
                    >
                      <Search className="h-3.5 w-3.5" />
                    </button>
                  </form>
                ) : activeTab !== 'profile' ? (
                  <div className="relative">
                    <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#787266]" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="تصفية بالاسم أو الرقم..."
                      className="w-48 rounded-md border border-white/15 bg-black/40 py-1.5 pr-8 pl-3 text-xs text-[#f3efe6] placeholder:text-[#6e695f] focus:border-[#c9a96e] focus:outline-none sm:w-56"
                    />
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={() => void loadActiveTabData()}
                  disabled={loading}
                  aria-label="تحديث القائمة"
                  className="cursor-pointer rounded-md border border-white/15 p-1.5 text-[#c6beb0] hover:border-[#c9a96e]/50 hover:text-[#f3efe6] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {statusBanner && (
              <div className="flex items-center justify-between gap-2 border-b border-emerald-500/20 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-200">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{statusBanner}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setStatusBanner('')}
                  className="cursor-pointer text-[11px] hover:underline"
                >
                  إغلاق
                </button>
              </div>
            )}

            {apiError && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/25 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
                <span className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span>{apiError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void loadActiveTabData()}
                  className="cursor-pointer rounded border border-rose-400/40 px-2.5 py-1 text-[11px] hover:bg-rose-500/20"
                >
                  إعادة المحاولة
                </button>
              </div>
            )}

            {/* Main Content */}
            {activeTab === 'profile' ? (
              <div className="flex-1 overflow-y-auto p-6">
                {loading ? (
                  <div className="mx-auto max-w-xl space-y-3">
                    <div className="h-20 animate-pulse rounded-xl bg-white/5" />
                    <div className="h-14 animate-pulse rounded-lg bg-white/5" />
                    <div className="h-14 animate-pulse rounded-lg bg-white/5" />
                  </div>
                ) : myProfile ? (
                  <div className="mx-auto max-w-xl space-y-4 rounded-xl border border-white/10 bg-[#0b0d12] p-6">
                    <div className="flex items-center gap-4">
                      {myProfile.photoUrl ? (
                        <img
                          src={myProfile.photoUrl}
                          alt={myProfile.displayName}
                          referrerPolicy="no-referrer"
                          className="h-16 w-16 rounded-full border border-[#c9a96e]/40 object-cover"
                        />
                      ) : (
                        <div className="flex h-16 w-16 items-center justify-center rounded-full border border-[#c9a96e]/35 bg-[#c9a96e]/10 text-[#e4c890]">
                          <UserCircle2 className="h-8 w-8" />
                        </div>
                      )}
                      <div>
                        <h3 className="text-lg font-bold text-[#f5f0e6]">{myProfile.displayName}</h3>
                        <p className="text-xs text-[#9b9588]">بيانات ملفك الشخصي من حساب Google</p>
                      </div>
                    </div>

                    <div className="space-y-2.5 border-t border-white/10 pt-4 text-xs">
                      <div className="flex justify-between gap-3">
                        <span className="text-[#9b9588]">البريد الإلكتروني</span>
                        <span dir="ltr" className="text-[#f3efe6]">
                          {myProfile.emails.join(', ') || 'غير متوفر'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-[#9b9588]">أرقام الهاتف</span>
                        <span dir="ltr" className="font-mono-num text-[#f3efe6]">
                          {myProfile.phones.join(', ') || 'غير متوفر'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-[#9b9588]">الجهة / الوظيفة</span>
                        <span className="text-[#f3efe6]">
                          {myProfile.organizations.join(' · ') || 'غير متوفر'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-[#9b9588]">العنوان</span>
                        <span className="text-[#f3efe6]">
                          {myProfile.addresses.join(' · ') || 'غير متوفر'}
                        </span>
                      </div>
                      {myProfile.birthday && (
                        <div className="flex justify-between gap-3">
                          <span className="text-[#9b9588]">تاريخ الميلاد</span>
                          <span dir="ltr" className="font-mono-num text-[#f3efe6]">
                            {myProfile.birthday}
                          </span>
                        </div>
                      )}
                      {myProfile.gender && (
                        <div className="flex justify-between gap-3">
                          <span className="text-[#9b9588]">الجنس</span>
                          <span className="text-[#f3efe6]">{myProfile.gender}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="py-12 text-center text-xs text-[#9b9588]">
                    تعذر قراءة بيانات الملف الشخصي.
                  </div>
                )}
              </div>
            ) : (
              <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-12">
                {/* Left/List Pane */}
                <div className="flex min-h-0 flex-col border-b border-white/10 md:col-span-5 md:border-b-0 md:border-l">
                  {loading ? (
                    <div className="space-y-2 p-3">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="h-14 animate-pulse rounded-lg bg-white/5" />
                      ))}
                    </div>
                  ) : currentList.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-[#9b9588]">
                      <Users className="mb-2 h-8 w-8 text-[#c9a96e]/50" />
                      <p>
                        {activeTab === 'directory'
                          ? directoryNote || 'اكتب اسماً أو بريداً للبحث في دليل المؤسسة.'
                          : 'لا توجد جهات اتصال مطابقة حالياً.'}
                      </p>
                    </div>
                  ) : (
                    <div className="flex-1 divide-y divide-white/6 overflow-y-auto">
                      {currentList.map((contact) => {
                        const isSelected = contact.resourceName === selectedResource && !formOpen;
                        return (
                          <button
                            key={contact.resourceName}
                            type="button"
                            onClick={() => {
                              setFormOpen(false);
                              setSelectedResource(contact.resourceName);
                            }}
                            className={`flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-right transition-colors ${
                              isSelected
                                ? 'bg-[#c9a96e]/12 text-[#f5f0e6]'
                                : 'hover:bg-white/[0.03] text-[#d6cdbc]'
                            }`}
                          >
                            {contact.photoUrl ? (
                              <img
                                src={contact.photoUrl}
                                alt={contact.displayName}
                                referrerPolicy="no-referrer"
                                className="h-9 w-9 shrink-0 rounded-full object-cover"
                              />
                            ) : (
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#c9a96e]/25 bg-[#c9a96e]/10 text-xs font-semibold text-[#e4c890]">
                                {contact.displayName.slice(0, 1).toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-semibold text-[#f3efe6]">
                                {contact.displayName}
                              </div>
                              <div dir="ltr" className="truncate text-right text-[11px] text-[#9b9588]">
                                {contact.phones[0] || contact.emails[0] || contact.organization || '—'}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Detail / Form Pane */}
                <div className="min-h-0 flex-1 overflow-y-auto p-5 md:col-span-7">
                  {formOpen ? (
                    <form onSubmit={handleRequestSave} className="space-y-4">
                      <div className="flex items-center justify-between border-b border-white/10 pb-3">
                        <h3 className="text-sm font-bold text-[#f5f0e6]">
                          {editingContact ? 'تعديل جهة الاتصال' : 'إضافة جهة اتصال جديدة'}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setFormOpen(false)}
                          className="cursor-pointer text-xs text-[#9b9588] hover:text-[#f3efe6]"
                        >
                          إلغاء
                        </button>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="block">
                          <span className="mb-1 block text-xs text-[#9b9588]">الاسم الأول *</span>
                          <input
                            type="text"
                            required
                            value={givenName}
                            onChange={(e) => setGivenName(e.target.value)}
                            className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-xs text-[#f3efe6] focus:border-[#c9a96e] focus:outline-none"
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-xs text-[#9b9588]">اسم العائلة</span>
                          <input
                            type="text"
                            value={familyName}
                            onChange={(e) => setFamilyName(e.target.value)}
                            className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-xs text-[#f3efe6] focus:border-[#c9a96e] focus:outline-none"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="block">
                          <span className="mb-1 block text-xs text-[#9b9588]">رقم الجوال</span>
                          <input
                            type="tel"
                            dir="ltr"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+966 50 123 4567"
                            className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-left font-mono-num text-xs text-[#f3efe6] focus:border-[#c9a96e] focus:outline-none"
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-xs text-[#9b9588]">البريد الإلكتروني</span>
                          <input
                            type="email"
                            dir="ltr"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="name@example.com"
                            className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-left text-xs text-[#f3efe6] focus:border-[#c9a96e] focus:outline-none"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="block">
                          <span className="mb-1 block text-xs text-[#9b9588]">الشركة / المعرض</span>
                          <input
                            type="text"
                            value={organization}
                            onChange={(e) => setOrganization(e.target.value)}
                            className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-xs text-[#f3efe6] focus:border-[#c9a96e] focus:outline-none"
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-xs text-[#9b9588]">المسمى الوظيفي</span>
                          <input
                            type="text"
                            value={jobTitle}
                            onChange={(e) => setJobTitle(e.target.value)}
                            className="w-full rounded-md border border-white/15 bg-black/40 px-3 py-2 text-xs text-[#f3efe6] focus:border-[#c9a96e] focus:outline-none"
                          />
                        </label>
                      </div>

                      {formError && <p className="text-xs text-[#e07a5f]">{formError}</p>}

                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setFormOpen(false)}
                          className="cursor-pointer rounded-md border border-white/15 px-4 py-2 text-xs text-[#c6beb0] hover:text-[#f3efe6]"
                        >
                          إلغاء
                        </button>
                        <button
                          type="submit"
                          className="cursor-pointer rounded-md bg-[#c9a96e] px-5 py-2 text-xs font-semibold text-[#111216] hover:bg-[#dec28c]"
                        >
                          {editingContact ? 'مراجعة وحفظ التعديلات' : 'مراجعة وإضافة'}
                        </button>
                      </div>
                    </form>
                  ) : selectedContact ? (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
                        <div className="flex items-center gap-3.5">
                          {selectedContact.photoUrl ? (
                            <img
                              src={selectedContact.photoUrl}
                              alt={selectedContact.displayName}
                              referrerPolicy="no-referrer"
                              className="h-14 w-14 rounded-full border border-[#c9a96e]/40 object-cover"
                            />
                          ) : (
                            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#c9a96e]/35 bg-[#c9a96e]/10 text-lg font-bold text-[#e4c890]">
                              {selectedContact.displayName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <h3 className="text-lg font-bold text-[#f5f0e6]">
                              {selectedContact.displayName}
                            </h3>
                            {(selectedContact.jobTitle || selectedContact.organization) && (
                              <p className="mt-0.5 text-xs text-[#a8a091]">
                                {[selectedContact.jobTitle, selectedContact.organization]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}
                          </div>
                        </div>

                        {activeTab === 'connections' && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditForm(selectedContact)}
                              aria-label={`تعديل ${selectedContact.displayName}`}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/15 px-3 py-1.5 text-xs text-[#e6dfd1] hover:border-[#c9a96e]/50"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>تعديل</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingMutation({
                                  type: 'delete',
                                  resourceName: selectedContact.resourceName,
                                  displayName: selectedContact.displayName,
                                })
                              }
                              aria-label={`حذف ${selectedContact.displayName}`}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>حذف</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Quick Action Buttons */}
                      <div className="flex flex-wrap gap-2">
                        {selectedContact.phones[0] && (
                          <a
                            href={`https://wa.me/${formatPhoneForWhatsApp(selectedContact.phones[0])}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/12 px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>واتساب</span>
                          </a>
                        )}
                        {selectedContact.emails[0] && (
                          <button
                            type="button"
                            onClick={() =>
                              onComposeEmail(
                                selectedContact.emails[0],
                                selectedContact.displayName
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#c9a96e]/35 bg-[#c9a96e]/12 px-3.5 py-2 text-xs font-medium text-[#e4c890] hover:bg-[#c9a96e]/20"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            <span>إرسال بريد عبر Gmail</span>
                          </button>
                        )}
                      </div>

                      {/* Contact Details */}
                      <div className="space-y-3 rounded-lg border border-white/10 bg-[#0b0d12] p-4 text-xs">
                        {selectedContact.phones.length > 0 && (
                          <div className="flex items-start gap-2.5">
                            <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#c9a96e]" />
                            <div className="space-y-1">
                              <div className="text-[11px] text-[#9b9588]">أرقام الهاتف</div>
                              {selectedContact.phones.map((ph, idx) => (
                                <a
                                  key={idx}
                                  href={buildTelHref(ph)}
                                  dir="ltr"
                                  className="block font-mono-num text-[#f3efe6] hover:text-[#e4c890]"
                                >
                                  {ph}
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                        {selectedContact.emails.length > 0 && (
                          <div className="flex items-start gap-2.5">
                            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#c9a96e]" />
                            <div className="space-y-1">
                              <div className="text-[11px] text-[#9b9588]">البريد الإلكتروني</div>
                              {selectedContact.emails.map((em, idx) => (
                                <div key={idx} dir="ltr" className="text-[#f3efe6]">
                                  {em}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {selectedContact.addresses.length > 0 && (
                          <div className="flex items-start gap-2.5">
                            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#c9a96e]" />
                            <div className="space-y-1">
                              <div className="text-[11px] text-[#9b9588]">العنوان</div>
                              {selectedContact.addresses.map((ad, idx) => (
                                <div key={idx} className="text-[#f3efe6]">
                                  {ad}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {selectedContact.phones.length === 0 &&
                          selectedContact.emails.length === 0 &&
                          selectedContact.addresses.length === 0 && (
                            <p className="text-[#9b9588]">لا توجد تفاصيل إضافية مسجلة.</p>
                          )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[#9b9588]">
                      <Users className="mb-2 h-8 w-8 text-[#c9a96e]/40" />
                      <p>اختر جهة اتصال لعرض تفاصيلها أو أضف جهة جديدة.</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mandatory Explicit Confirmation Dialog for Mutations */}
        {pendingMutation && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4">
            <div
              role="alertdialog"
              aria-modal="true"
              className="w-full max-w-md rounded-xl border border-[#c9a96e]/40 bg-[#14171f] p-5 shadow-2xl"
            >
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#e4c890]" />
                <div>
                  <h3 className="text-sm font-bold text-[#f5f0e6]">
                    {pendingMutation.type === 'delete'
                      ? 'تأكيد حذف جهة الاتصال'
                      : pendingMutation.type === 'update'
                        ? 'تأكيد تحديث جهة الاتصال'
                        : 'تأكيد إضافة جهة الاتصال'}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#c6beb0]">
                    {pendingMutation.type === 'delete'
                      ? `هل أنت متأكد من حذف «${pendingMutation.displayName}» نهائياً من جهات اتصال Google؟ لا يمكن التراجع عن هذا الإجراء.`
                      : pendingMutation.type === 'update'
                        ? `سيتم تحديث بيانات «${pendingMutation.originalName}» في حساب Google Contacts الخاص بك.`
                        : `سيتم إنشاء جهة اتصال جديدة باسم «${[pendingMutation.input.givenName, pendingMutation.input.familyName].filter(Boolean).join(' ')}» في حساب Google Contacts الخاص بك.`}
                  </p>
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => setPendingMutation(null)}
                  className="cursor-pointer rounded-md border border-white/15 px-4 py-2 text-xs text-[#d6cdbc] hover:text-[#f3efe6] disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => void handleConfirmMutation()}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold disabled:opacity-60 ${
                    pendingMutation.type === 'delete'
                      ? 'bg-rose-600 text-white hover:bg-rose-500'
                      : 'bg-[#c9a96e] text-[#111216] hover:bg-[#dec28c]'
                  }`}
                >
                  {mutating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    {pendingMutation.type === 'delete' ? 'تأكيد الحذف' : 'تأكيد'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
