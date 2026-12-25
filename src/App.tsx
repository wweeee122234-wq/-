import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccountModal } from './components/AccountModal';
import { AdminPage } from './components/AdminPage';
import { CartDrawer } from './components/CartDrawer';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { MessagesModal } from './components/MessagesModal';
import { OrdersModal } from './components/OrdersModal';
import { ProductDetailModal } from './components/ProductDetailModal';
import { SellWatchView } from './components/SellWatchView';
import { StoreView } from './components/StoreView';
import { INITIAL_WATCH_LISTINGS } from './data/marketplaceCatalog';
import {
  AppSectionId,
  CartItem,
  MarketplaceOrder,
  MessageThread,
  PledgeRecord,
  UserAccount,
  WatchListing,
} from './types/marketplace';
import {
  addItemToCart,
  appendMessageToThreads,
  CART_STORAGE_KEY,
  clampCommissionRate,
  COMMISSION_RATE_STORAGE_KEY,
  countCartItems,
  DEFAULT_PLATFORM_COMMISSION_PCT,
  getListingContactPhone,
  getListingSellerLabel,
  MESSAGES_STORAGE_KEY,
  ORDERS_STORAGE_KEY,
  safeLoadArray,
  safeLoadObject,
  safeSaveArray,
  safeSaveObject,
  updateCartQuantity,
  USER_ACCOUNT_STORAGE_KEY,
  USER_LISTINGS_STORAGE_KEY,
  WISHLIST_STORAGE_KEY,
} from './utils/marketplaceLogic';

export default function App() {
  const [activeSection, setActiveSection] = useState<AppSectionId>('store');
  const [cartOpen, setCartOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [isAdminRoute, setIsAdminRoute] = useState(
    () => window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/')
  );
  const [accountOpen, setAccountOpen] = useState(false);
  const [selectedListing, setSelectedListing] = useState<WatchListing | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(
        window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/')
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Marketplace State (persisted locally)
  const [userAccount, setUserAccount] = useState<UserAccount | null>(() =>
    safeLoadObject<UserAccount>(USER_ACCOUNT_STORAGE_KEY)
  );
  const [userListings, setUserListings] = useState<WatchListing[]>(() =>
    safeLoadArray<WatchListing>(USER_LISTINGS_STORAGE_KEY)
  );
  const [cartItems, setCartItems] = useState<CartItem[]>(() =>
    safeLoadArray<CartItem>(CART_STORAGE_KEY)
  );
  const [orders, setOrders] = useState<MarketplaceOrder[]>(() =>
    safeLoadArray<MarketplaceOrder>(ORDERS_STORAGE_KEY)
  );
  const [messageThreads, setMessageThreads] = useState<MessageThread[]>(() =>
    safeLoadArray<MessageThread>(MESSAGES_STORAGE_KEY)
  );
  const [wishlistIds, setWishlistIds] = useState<string[]>(() =>
    safeLoadArray<string>(WISHLIST_STORAGE_KEY)
  );
  const [commissionRatePct, setCommissionRatePct] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(COMMISSION_RATE_STORAGE_KEY);
      if (saved !== null) return clampCommissionRate(Number(saved));
    } catch {
      // ignore storage errors
    }
    return DEFAULT_PLATFORM_COMMISSION_PCT;
  });

  useEffect(() => safeSaveObject(USER_ACCOUNT_STORAGE_KEY, userAccount), [userAccount]);
  useEffect(() => safeSaveArray(USER_LISTINGS_STORAGE_KEY, userListings), [userListings]);
  useEffect(() => safeSaveArray(CART_STORAGE_KEY, cartItems), [cartItems]);
  useEffect(() => safeSaveArray(ORDERS_STORAGE_KEY, orders), [orders]);
  useEffect(() => safeSaveArray(MESSAGES_STORAGE_KEY, messageThreads), [messageThreads]);
  useEffect(() => safeSaveArray(WISHLIST_STORAGE_KEY, wishlistIds), [wishlistIds]);
  useEffect(() => {
    try {
      localStorage.setItem(COMMISSION_RATE_STORAGE_KEY, String(commissionRatePct));
    } catch {
      // ignore storage errors
    }
  }, [commissionRatePct]);

  // Sync authoritative commission rate from server on initial boot
  useEffect(() => {
    fetch('/api/payments/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.commissionRatePct === 'number') {
          setCommissionRatePct(clampCommissionRate(data.commissionRatePct));
        }
      })
      .catch(() => {
        // Keep local fallback quietly
      });
  }, []);

  const allListings = useMemo(
    () => [...userListings, ...INITIAL_WATCH_LISTINGS],
    [userListings]
  );

  const cartCount = useMemo(() => countCartItems(cartItems), [cartItems]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 2600);
  }, []);

  const handleToggleWishlist = useCallback(
    (id: string) => {
      setWishlistIds((prev) => {
        const exists = prev.includes(id);
        showToast(exists ? 'تمت إزالة الساعة من المفضلة' : 'تم حفظ الساعة في المفضلة');
        return exists ? prev.filter((item) => item !== id) : [id, ...prev];
      });
    },
    [showToast]
  );

  const handleAddListingToCart = useCallback(
    (listing: WatchListing) => {
      setCartItems((prev) =>
        addItemToCart(prev, {
          id: listing.id,
          listingId: listing.id,
          titleAr: listing.titleAr,
          subtitleAr: `${listing.brand} · ${listing.condition === 'new' ? 'جديد' : 'مستعمل'}`,
          priceUsd: listing.priceUsd,
          imageUrl: listing.imageUrl,
          kind: 'store-watch',
        })
      );
      showToast(`تمت إضافة «${listing.titleAr}» إلى السلة`);
    },
    [showToast]
  );

  const handleOrderComplete = useCallback((order: MarketplaceOrder) => {
    setOrders((prev) => [order, ...prev].slice(0, 30));
    setCartItems([]);
  }, []);

  const handlePublishListing = useCallback(
    (listing: WatchListing) => {
      setUserListings((prev) => [listing, ...prev]);
      fetch('/api/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: listing.id,
          brand: listing.brand,
          titleAr: listing.titleAr,
          reference: listing.reference,
          year: listing.year,
          condition: listing.condition,
          conditionGradeAr: listing.conditionGradeAr,
          priceUsd: listing.priceUsd,
          sellerNameAr: getListingSellerLabel(listing),
          sellerPhone: getListingContactPhone(listing),
          hasBox: listing.hasBox,
          hasPapers: listing.hasPapers,
          photosCount: listing.imageUrls?.length ?? (listing.imageUrl ? 1 : 0),
        }),
      }).catch(() => {});
      showToast('تم نشر ساعتك في المتجر بنجاح');
    },
    [showToast]
  );

  const handleDeleteUserListing = useCallback(
    (id: string) => {
      setUserListings((prev) => prev.filter((l) => l.id !== id));
      showToast('تم حذف العرض من المتجر');
    },
    [showToast]
  );

  const handleSaveAccount = useCallback(
    (nextAccount: UserAccount, _pledge?: PledgeRecord) => {
      setUserAccount(nextAccount);
      showToast(`تم توثيق حساب ${nextAccount.fullName} وحفظ التعهد بنجاح`);
    },
    [showToast]
  );

  const handleSignOut = useCallback(() => {
    setUserAccount(null);
    setAccountOpen(false);
    showToast('تم تسجيل الخروج من الحساب');
  }, [showToast]);

  const handleSendListingMessage = useCallback(
    (
      listing: WatchListing,
      payload: { buyerName: string; buyerPhone: string; body: string }
    ): string => {
      const createdAt = new Date().toLocaleString('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
        day: 'numeric',
        month: 'short',
      });
      const threadId = `thr_${listing.id}`;
      setMessageThreads((prev) =>
        appendMessageToThreads(
          prev,
          {
            listingId: listing.id,
            listingTitleAr: listing.titleAr,
            listingBrand: listing.brand,
            listingReference: listing.reference,
            listingImageUrl: listing.imageUrl,
            sellerNameAr: getListingSellerLabel(listing),
            sellerPhone: getListingContactPhone(listing),
            buyerName: payload.buyerName,
            buyerPhone: payload.buyerPhone,
          },
          {
            id: `msg_${Date.now()}`,
            senderRole: 'buyer',
            senderName: payload.buyerName,
            senderPhone: payload.buyerPhone,
            body: payload.body,
            createdAt,
          }
        )
      );
      fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          threadId,
          listingId: listing.id,
          listingTitleAr: listing.titleAr,
          sellerNameAr: getListingSellerLabel(listing),
          sellerPhone: getListingContactPhone(listing),
          buyerName: payload.buyerName,
          buyerPhone: payload.buyerPhone,
          senderRole: 'buyer',
          senderName: payload.buyerName,
          senderPhone: payload.buyerPhone,
          body: payload.body,
          createdAt,
        }),
      }).catch(() => {});
      showToast('تم إرسال رسالتك إلى البائع');
      return threadId;
    },
    [showToast]
  );

  const handleReplyThread = useCallback(
    (
      threadId: string,
      payload: { senderRole: 'buyer' | 'seller'; senderName: string; senderPhone?: string; body: string }
    ) => {
      const createdAt = new Date().toLocaleString('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
        day: 'numeric',
        month: 'short',
      });
      setMessageThreads((prev) => {
        const target = prev.find((t) => t.id === threadId);
        if (!target) return prev;
        fetch('/api/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            threadId,
            listingId: target.listingId,
            listingTitleAr: target.listingTitleAr,
            sellerNameAr: target.sellerNameAr,
            sellerPhone: target.sellerPhone,
            buyerName: target.buyerName,
            buyerPhone: target.buyerPhone,
            senderRole: payload.senderRole,
            senderName: payload.senderName,
            senderPhone: payload.senderPhone,
            body: payload.body,
            createdAt,
          }),
        }).catch(() => {});
        return appendMessageToThreads(
          prev,
          {
            listingId: target.listingId,
            listingTitleAr: target.listingTitleAr,
            listingBrand: target.listingBrand,
            listingReference: target.listingReference,
            listingImageUrl: target.listingImageUrl,
            sellerNameAr: target.sellerNameAr,
            sellerPhone: target.sellerPhone,
            buyerName: target.buyerName,
            buyerPhone: target.buyerPhone,
          },
          {
            id: `msg_${Date.now()}`,
            senderRole: payload.senderRole,
            senderName: payload.senderName,
            senderPhone: payload.senderPhone,
            body: payload.body,
            createdAt,
          }
        );
      });
    },
    []
  );

  const handleDeleteThread = useCallback(
    (threadId: string) => {
      setMessageThreads((prev) => prev.filter((t) => t.id !== threadId));
      showToast('تم حذف المحادثة');
    },
    [showToast]
  );

  const handleOpenMessages = useCallback((threadId?: string) => {
    setActiveThreadId(threadId ?? null);
    setMessagesOpen(true);
  }, []);

  const handleBackToStoreFromAdmin = useCallback(() => {
    window.history.pushState({}, '', '/');
    setIsAdminRoute(false);
    window.scrollTo({ top: 0 });
  }, []);

  if (isAdminRoute) {
    return (
      <AdminPage
        onBackToStore={handleBackToStoreFromAdmin}
        onCommissionChanged={(nextRate) => setCommissionRatePct(clampCommissionRate(nextRate))}
        onDeleteListingLocally={(id) => setUserListings((prev) => prev.filter((l) => l.id !== id))}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#0b0c0f] text-[#f3efe6]">
      <Header
        activeSection={activeSection}
        cartCount={cartCount}
        ordersCount={orders.length}
        messagesCount={messageThreads.length}
        account={userAccount}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenCart={() => setCartOpen(true)}
        onOpenOrders={() => setOrdersOpen(true)}
        onOpenMessages={() => handleOpenMessages()}
        onOpenAccount={() => setAccountOpen(true)}
      />

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-6 left-6 z-50 rounded-md border border-[#c9a96e]/40 bg-[#14171d] px-4 py-2.5 text-xs font-medium text-[#f3efe6] shadow-2xl"
        >
          {toastMsg}
        </div>
      )}

      <main className="flex-1">
        {activeSection === 'store' && (
          <StoreView
            listings={allListings}
            wishlistIds={wishlistIds}
            onToggleWishlist={handleToggleWishlist}
            onSelectListing={setSelectedListing}
            onAddToCart={handleAddListingToCart}
            onNavigate={(sec) => {
              setActiveSection(sec);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activeSection === 'sell' && (
          <SellWatchView
            commissionRatePct={commissionRatePct}
            account={userAccount}
            onOpenAccount={() => setAccountOpen(true)}
            onPublishListing={handlePublishListing}
            onGoToStore={() => {
              setActiveSection('store');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}
      </main>

      <Footer
        commissionRatePct={commissionRatePct}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenMessages={() => handleOpenMessages()}
        onOpenOrders={() => setOrdersOpen(true)}
        onOpenAccount={() => setAccountOpen(true)}
      />

      <ProductDetailModal
        listing={selectedListing}
        account={userAccount}
        onClose={() => setSelectedListing(null)}
        onAddToCart={handleAddListingToCart}
        onDeleteUserListing={handleDeleteUserListing}
        onSendMessage={handleSendListingMessage}
        onOpenMessages={handleOpenMessages}
      />

      <MessagesModal
        open={messagesOpen}
        threads={messageThreads}
        initialThreadId={activeThreadId}
        account={userAccount}
        onClose={() => setMessagesOpen(false)}
        onSendReply={handleReplyThread}
        onDeleteThread={handleDeleteThread}
      />

      <CartDrawer
        open={cartOpen}
        items={cartItems}
        account={userAccount}
        onClose={() => setCartOpen(false)}
        onUpdateQty={(id, delta) => setCartItems((prev) => updateCartQuantity(prev, id, delta))}
        onRemoveItem={(id) => setCartItems((prev) => prev.filter((i) => i.id !== id))}
        onOrderComplete={handleOrderComplete}
        onOpenOrders={() => setOrdersOpen(true)}
      />

      <OrdersModal
        open={ordersOpen}
        orders={orders}
        onClose={() => setOrdersOpen(false)}
      />

      <AccountModal
        open={accountOpen}
        account={userAccount}
        commissionRatePct={commissionRatePct}
        onClose={() => setAccountOpen(false)}
        onSaveAccount={handleSaveAccount}
        onSignOut={handleSignOut}
      />
    </div>
  );
}
