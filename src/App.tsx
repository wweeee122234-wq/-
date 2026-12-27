import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { AdminPage } from './components/AdminPage';
import { CartDrawer } from './components/CartDrawer';
import { CommissionPaymentModal } from './components/CommissionPaymentModal';
import { ContactsModal } from './components/ContactsModal';
import { Footer } from './components/Footer';
import { GmailComposeDraft, GmailModal } from './components/GmailModal';
import { Header } from './components/Header';
import { MessagesModal } from './components/MessagesModal';
import { OrdersModal } from './components/OrdersModal';
import { ProductDetailModal } from './components/ProductDetailModal';
import { SellWatchView } from './components/SellWatchView';
import { StoreView } from './components/StoreView';
import {
  clearGoogleAccessToken,
  googleWorkspaceSignIn,
  googleWorkspaceSignOut,
  initGoogleAuth,
} from './services/googleAuth';
import { chatSocket, type ChatConnectionStatus } from './services/chatSocket';
import {
  deleteChatThreadFromFirestore,
  deleteListingFromFirestore,
  loadPublicListingsFromFirestore,
  loadUserChatThreadsFromFirestore,
  loadUserOrdersFromFirestore,
  loadWishlistFromFirestore,
  saveChatMessageToFirestore,
  saveListingToFirestore,
  saveOrderToFirestore,
  saveWishlistToFirestore,
} from './services/firebase';
import { INITIAL_WATCH_LISTINGS } from './data/marketplaceCatalog';
import {
  AppSectionId,
  CartItem,
  MarketplaceOrder,
  MessageThread,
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
  getThreadIdForListing,
  mergeServerThreads,
  MESSAGES_STORAGE_KEY,
  ORDERS_STORAGE_KEY,
  safeLoadArray,
  safeSaveArray,
  updateCartQuantity,
  upsertIncomingServerThread,
  USER_LISTINGS_STORAGE_KEY,
  WISHLIST_STORAGE_KEY,
} from './utils/marketplaceLogic';

export default function App() {
  const [activeSection, setActiveSection] = useState<AppSectionId>('store');
  const [cartOpen, setCartOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [pendingChatListing, setPendingChatListing] = useState<WatchListing | null>(null);
  const [chatConnectionStatus, setChatConnectionStatus] =
    useState<ChatConnectionStatus>('connecting');
  const [roomOnlineCounts, setRoomOnlineCounts] = useState<Record<string, number>>({});
  const [typingState, setTypingState] = useState<{
    threadId: string;
    senderRole: 'buyer' | 'seller';
    senderName: string;
    isTyping: boolean;
  } | null>(null);
  const sentMessageIdsRef = useRef<Set<string>>(new Set());
  const typingClearTimerRef = useRef<number | null>(null);
  const messagesOpenRef = useRef(messagesOpen);
  useEffect(() => {
    messagesOpenRef.current = messagesOpen;
  }, [messagesOpen]);
  const [isAdminRoute, setIsAdminRoute] = useState(
    () => window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/')
  );
  const [gmailOpen, setGmailOpen] = useState(false);
  const [contactsOpen, setContactsOpen] = useState(false);
  const [commissionModalOpen, setCommissionModalOpen] = useState(false);
  const [gmailInitialCompose, setGmailInitialCompose] = useState<GmailComposeDraft | null>(null);
  const [selectedListing, setSelectedListing] = useState<WatchListing | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  // Google Workspace Auth & In-Memory Gmail Access Token
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);
  const [isGoogleLoggingIn, setIsGoogleLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (signedInUser, accessToken) => {
        setGoogleUser(signedInUser);
        setGoogleAccessToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setGoogleAccessToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      },
      (firebaseUser) => {
        setGoogleUser(firebaseUser);
      }
    );
    return unsubscribe;
  }, []);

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

  // Sync authoritative commission rate and public Firestore watch listings on boot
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

    loadPublicListingsFromFirestore()
      .then((remoteListings) => {
        if (remoteListings.length > 0) {
          setUserListings((prev) => {
            const byId = new Map<string, WatchListing>();
            for (const item of prev) byId.set(item.id, item);
            for (const item of remoteListings) {
              if (!byId.has(item.id)) byId.set(item.id, item);
            }
            return Array.from(byId.values());
          });
        }
      })
      .catch(() => {
        // Keep local listings if Firestore listings are unavailable
      });

    fetch('/api/messages')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.threads) && data.threads.length > 0) {
          setMessageThreads((prev) => mergeServerThreads(prev, data.threads as MessageThread[]));
        }
      })
      .catch(() => {});
  }, []);

  const verifiedUid = googleUser && googleUser.emailVerified ? googleUser.uid : null;
  useEffect(() => {
    if (!verifiedUid) return;
    let cancelled = false;

    Promise.allSettled([
      loadUserOrdersFromFirestore(verifiedUid),
      loadWishlistFromFirestore(verifiedUid),
      loadUserChatThreadsFromFirestore(verifiedUid),
    ]).then(([ordersRes, wishRes, chatRes]) => {
      if (cancelled) return;
      if (ordersRes.status === 'fulfilled' && ordersRes.value.length > 0) {
        setOrders((prev) => {
          const seen = new Set(prev.map((o) => o.orderNumber));
          const merged = [...prev];
          for (const ord of ordersRes.value) {
            if (!seen.has(ord.orderNumber)) merged.push(ord);
          }
          return merged.slice(0, 30);
        });
      }
      if (wishRes.status === 'fulfilled' && wishRes.value) {
        setWishlistIds((prev) => Array.from(new Set([...prev, ...wishRes.value!])).slice(0, 100));
      }
      if (chatRes.status === 'fulfilled' && chatRes.value.length > 0) {
        setMessageThreads((prev) => mergeServerThreads(prev, chatRes.value));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [verifiedUid]);

  const allListings = useMemo(
    () => [...userListings, ...INITIAL_WATCH_LISTINGS],
    [userListings]
  );

  const cartCount = useMemo(() => countCartItems(cartItems), [cartItems]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 2600);
  }, []);

  // Real-time WebSocket connection for buyer-seller live chat
  useEffect(() => {
    chatSocket.setCallbacks({
      onStatusChange: (status) => {
        setChatConnectionStatus(status);
      },
      onInit: (serverThreads) => {
        setMessageThreads((prev) => mergeServerThreads(prev, serverThreads));
      },
      onMessage: (serverThread, incomingMsg) => {
        setMessageThreads((prev) => upsertIncomingServerThread(prev, serverThread));
        if (!sentMessageIdsRef.current.has(incomingMsg.id) && !messagesOpenRef.current) {
          showToast(`رسالة جديدة في محادثة «${serverThread.listingTitleAr}»`);
        }
      },
      onDeleted: (threadId) => {
        setMessageThreads((prev) => prev.filter((t) => t.id !== threadId));
      },
      onPresence: (threadId, onlineCount) => {
        setRoomOnlineCounts((prev) => ({ ...prev, [threadId]: onlineCount }));
      },
      onTyping: (threadId, senderRole, senderName, isTyping) => {
        setTypingState({ threadId, senderRole, senderName, isTyping });
        if (typingClearTimerRef.current !== null) {
          window.clearTimeout(typingClearTimerRef.current);
        }
        if (isTyping) {
          typingClearTimerRef.current = window.setTimeout(() => {
            setTypingState(null);
          }, 3500);
        }
      },
    });
    chatSocket.connect();
    return () => {
      if (typingClearTimerRef.current !== null) {
        window.clearTimeout(typingClearTimerRef.current);
      }
      chatSocket.disconnect();
    };
  }, [showToast]);

  const handleToggleWishlist = useCallback(
    (id: string) => {
      setWishlistIds((prev) => {
        const exists = prev.includes(id);
        showToast(exists ? 'تمت إزالة الساعة من المفضلة' : 'تم حفظ الساعة في المفضلة');
        const next = exists ? prev.filter((item) => item !== id) : [id, ...prev];
        if (verifiedUid) {
          void saveWishlistToFirestore(verifiedUid, next).catch(() => {});
        }
        return next;
      });
    },
    [showToast, verifiedUid]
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
          sellerNameAr: getListingSellerLabel(listing),
          sellerBankName: listing.sellerBankName,
          sellerIbanMasked: listing.sellerIbanMasked,
          kind: 'store-watch',
        })
      );
      showToast(`تمت إضافة «${listing.titleAr}» إلى السلة`);
    },
    [showToast]
  );

  const handleOrderComplete = useCallback(
    (order: MarketplaceOrder) => {
      setOrders((prev) => [order, ...prev].slice(0, 30));
      setCartItems([]);
      if (verifiedUid) {
        void saveOrderToFirestore(verifiedUid, order).catch(() => {});
      }
    },
    [verifiedUid]
  );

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
          sellerBankName: listing.sellerBankName,
          sellerIbanMasked: listing.sellerIbanMasked,
          hasBox: listing.hasBox,
          hasPapers: listing.hasPapers,
          photosCount: listing.imageUrls?.length ?? (listing.imageUrl ? 1 : 0),
        }),
      }).catch(() => {});
      if (verifiedUid) {
        void saveListingToFirestore(verifiedUid, listing).catch(() => {});
      }
      showToast('تم نشر ساعتك في المتجر بنجاح');
    },
    [showToast, verifiedUid]
  );

  const handleDeleteUserListing = useCallback(
    (id: string) => {
      setUserListings((prev) => prev.filter((l) => l.id !== id));
      if (verifiedUid) {
        void deleteListingFromFirestore(id).catch(() => {});
      }
      showToast('تم حذف العرض من المتجر');
    },
    [showToast, verifiedUid]
  );

  const handleGoogleSignIn = useCallback(async (): Promise<User | null> => {
    setIsGoogleLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleWorkspaceSignIn();
      if (result) {
        setGoogleUser(result.user);
        setGoogleAccessToken(result.accessToken);
        setNeedsAuth(false);
        showToast(`تم ربط حساب Gmail (${result.user.email ?? 'Google'}) بنجاح`);
        return result.user;
      }
      return null;
    } catch (err) {
      console.error('Google Sign-In failed:', err);
      setAuthNotice('تعذر إتمام تسجيل الدخول بحساب Google. يرجى السماح بالنوافذ المنبثقة والمحاولة مرة أخرى.');
      return null;
    } finally {
      setIsGoogleLoggingIn(false);
    }
  }, [showToast]);

  const handleGoogleSignOut = useCallback(async () => {
    await googleWorkspaceSignOut();
    setGoogleUser(null);
    setGoogleAccessToken(null);
    setNeedsAuth(true);
    showToast('تم فصل حساب Gmail');
  }, [showToast]);

  const handleGoogleUnauthorized = useCallback(() => {
    clearGoogleAccessToken();
    setGoogleAccessToken(null);
    setNeedsAuth(true);
  }, []);

  const handleSendReceiptViaGmail = useCallback((order: MarketplaceOrder) => {
    const itemsList = order.lineItems
      .map((li) => `- ${li.titleAr} (×${li.quantity}): $${li.unitPriceUsd * li.quantity}`)
      .join('\n');
    setGmailInitialCompose({
      to: order.email,
      subject: `إيصال طلب #${order.orderNumber} — DAR AL-TAJ`,
      body:
        `مرحباً ${order.customerName},\n\n` +
        `تفاصيل طلبك لدى DAR AL-TAJ:\n` +
        `رقم الطلب: #${order.orderNumber}\n` +
        `المرجع: ${order.paymentReference}\n` +
        `الحالة: ${order.statusLabelAr}\n` +
        `طريقة الدفع: ${order.paymentLabelAr}\n` +
        `المدينة: ${order.city}\n\n` +
        `القطع:\n${itemsList}\n\n` +
        `صافي مستحقات البائع (بعد خصم العمولة): $${order.sellerPayoutUsd}\n` +
        `عمولة المنصة حسب أسعار الساعات (${order.commissionRatePct}% لحساب دار التاج فقط): $${order.platformFeeUsd}\n` +
        `الإجمالي: $${order.totalUsd}\n\n` +
        `مع تحيات دار التاج للساعات الفاخرة`,
    });
    setGmailOpen(true);
  }, []);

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
      const threadId = getThreadIdForListing(listing.id);
      const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      sentMessageIdsRef.current.add(messageId);

      const sellerNameAr = getListingSellerLabel(listing);
      const sellerPhone = getListingContactPhone(listing);

      setMessageThreads((prev) =>
        appendMessageToThreads(
          prev,
          {
            listingId: listing.id,
            listingTitleAr: listing.titleAr,
            listingBrand: listing.brand,
            listingReference: listing.reference,
            listingImageUrl: listing.imageUrl,
            sellerNameAr,
            sellerPhone,
            buyerName: payload.buyerName,
            buyerPhone: payload.buyerPhone,
          },
          {
            id: messageId,
            senderRole: 'buyer',
            senderName: payload.buyerName,
            senderPhone: payload.buyerPhone,
            body: payload.body,
            createdAt,
          }
        )
      );

      chatSocket.sendMessage({
        threadId,
        messageId,
        listingId: listing.id,
        listingTitleAr: listing.titleAr,
        listingBrand: listing.brand,
        listingReference: listing.reference,
        listingImageUrl: listing.imageUrl?.startsWith('data:') ? undefined : listing.imageUrl,
        sellerNameAr,
        sellerPhone,
        buyerName: payload.buyerName,
        buyerPhone: payload.buyerPhone,
        senderRole: 'buyer',
        senderName: payload.buyerName,
        senderPhone: payload.buyerPhone,
        body: payload.body,
        createdAt,
      });

      if (verifiedUid) {
        void saveChatMessageToFirestore(
          verifiedUid,
          {
            id: threadId,
            listingId: listing.id,
            listingTitleAr: listing.titleAr,
            listingBrand: listing.brand,
            listingReference: listing.reference,
            listingImageUrl: listing.imageUrl,
            sellerNameAr,
            sellerPhone,
            buyerName: payload.buyerName,
            buyerPhone: payload.buyerPhone,
            updatedAt: createdAt,
          },
          {
            id: messageId,
            senderRole: 'buyer',
            senderName: payload.buyerName,
            senderPhone: payload.buyerPhone,
            body: payload.body,
            createdAt,
          }
        ).catch(() => {});
      }

      showToast('تم إرسال رسالتك إلى البائع');
      return threadId;
    },
    [showToast, verifiedUid]
  );

  const handleSendChatMessage = useCallback(
    (payload: {
      thread: MessageThread;
      senderRole: 'buyer' | 'seller';
      senderName: string;
      senderPhone?: string;
      buyerName: string;
      buyerPhone?: string;
      body: string;
    }) => {
      const createdAt = new Date().toLocaleString('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
        day: 'numeric',
        month: 'short',
      });
      const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      sentMessageIdsRef.current.add(messageId);
      const { thread } = payload;

      setMessageThreads((prev) =>
        appendMessageToThreads(
          prev,
          {
            listingId: thread.listingId,
            listingTitleAr: thread.listingTitleAr,
            listingBrand: thread.listingBrand,
            listingReference: thread.listingReference,
            listingImageUrl: thread.listingImageUrl,
            sellerNameAr: thread.sellerNameAr,
            sellerPhone: thread.sellerPhone,
            buyerName: payload.buyerName,
            buyerPhone: payload.buyerPhone,
          },
          {
            id: messageId,
            senderRole: payload.senderRole,
            senderName: payload.senderName,
            senderPhone: payload.senderPhone,
            body: payload.body,
            createdAt,
          }
        )
      );

      chatSocket.sendMessage({
        threadId: thread.id,
        messageId,
        listingId: thread.listingId,
        listingTitleAr: thread.listingTitleAr,
        listingBrand: thread.listingBrand,
        listingReference: thread.listingReference,
        listingImageUrl: thread.listingImageUrl?.startsWith('data:')
          ? undefined
          : thread.listingImageUrl,
        sellerNameAr: thread.sellerNameAr,
        sellerPhone: thread.sellerPhone,
        buyerName: payload.buyerName,
        buyerPhone: payload.buyerPhone,
        senderRole: payload.senderRole,
        senderName: payload.senderName,
        senderPhone: payload.senderPhone,
        body: payload.body,
        createdAt,
      });

      if (verifiedUid) {
        void saveChatMessageToFirestore(
          verifiedUid,
          {
            id: thread.id,
            listingId: thread.listingId,
            listingTitleAr: thread.listingTitleAr,
            listingBrand: thread.listingBrand,
            listingReference: thread.listingReference,
            listingImageUrl: thread.listingImageUrl,
            sellerNameAr: thread.sellerNameAr,
            sellerPhone: thread.sellerPhone,
            buyerName: payload.buyerName,
            buyerPhone: payload.buyerPhone,
            updatedAt: createdAt,
          },
          {
            id: messageId,
            senderRole: payload.senderRole,
            senderName: payload.senderName,
            senderPhone: payload.senderPhone,
            body: payload.body,
            createdAt,
          }
        ).catch(() => {});
      }

      setPendingChatListing((curr) =>
        curr && getThreadIdForListing(curr.id) === thread.id ? null : curr
      );
    },
    [verifiedUid]
  );

  const handleDeleteThread = useCallback(
    (threadId: string) => {
      setMessageThreads((prev) => prev.filter((t) => t.id !== threadId));
      chatSocket.deleteThread(threadId);
      if (verifiedUid) {
        void deleteChatThreadFromFirestore(verifiedUid, threadId).catch(() => {});
      }
      showToast('تم حذف المحادثة');
    },
    [showToast, verifiedUid]
  );

  const handleOpenMessages = useCallback((threadId?: string) => {
    setPendingChatListing(null);
    setActiveThreadId(threadId ?? null);
    setMessagesOpen(true);
  }, []);

  const handleStartListingChat = useCallback((listing: WatchListing) => {
    setPendingChatListing(listing);
    setActiveThreadId(getThreadIdForListing(listing.id));
    setMessagesOpen(true);
  }, []);

  const handleJoinChatRoom = useCallback(
    (threadId: string, role: 'buyer' | 'seller', name: string) => {
      chatSocket.joinRoom(threadId, role, name);
    },
    []
  );

  const handleLeaveChatRoom = useCallback(() => {
    chatSocket.leaveRoom();
  }, []);

  const handleSendChatTyping = useCallback(
    (threadId: string, role: 'buyer' | 'seller', name: string, isTyping: boolean) => {
      chatSocket.sendTyping(threadId, role, name, isTyping);
    },
    []
  );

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
        isGmailConnected={!needsAuth && Boolean(googleAccessToken)}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenCart={() => setCartOpen(true)}
        onOpenOrders={() => setOrdersOpen(true)}
        onOpenMessages={() => handleOpenMessages()}
        onOpenGmail={() => setGmailOpen(true)}
        onOpenContacts={() => setContactsOpen(true)}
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
            commissionRatePct={commissionRatePct}
            wishlistIds={wishlistIds}
            onToggleWishlist={handleToggleWishlist}
            onSelectListing={setSelectedListing}
            onAddToCart={handleAddListingToCart}
            onStartChat={handleStartListingChat}
            onNavigate={(sec) => {
              setActiveSection(sec);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {activeSection === 'sell' && (
          <SellWatchView
            commissionRatePct={commissionRatePct}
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
        onOpenGmail={() => setGmailOpen(true)}
        onOpenContacts={() => setContactsOpen(true)}
        onOpenCommissionPayment={() => setCommissionModalOpen(true)}
      />

      <ProductDetailModal
        listing={selectedListing}
        account={null}
        commissionRatePct={commissionRatePct}
        activeThreadCount={
          selectedListing
            ? messageThreads.find((t) => t.id === getThreadIdForListing(selectedListing.id))?.messages
                .length ?? 0
            : 0
        }
        onClose={() => setSelectedListing(null)}
        onAddToCart={handleAddListingToCart}
        onDeleteUserListing={handleDeleteUserListing}
        onSendMessage={handleSendListingMessage}
        onOpenMessages={handleOpenMessages}
        onStartChat={handleStartListingChat}
      />

      <MessagesModal
        open={messagesOpen}
        threads={messageThreads}
        initialThreadId={activeThreadId}
        pendingListing={pendingChatListing}
        account={null}
        connectionStatus={chatConnectionStatus}
        roomOnlineCounts={roomOnlineCounts}
        typingState={typingState}
        onClose={() => {
          setMessagesOpen(false);
          setPendingChatListing(null);
        }}
        onJoinRoom={handleJoinChatRoom}
        onLeaveRoom={handleLeaveChatRoom}
        onSendTyping={handleSendChatTyping}
        onSendChatMessage={handleSendChatMessage}
        onDeleteThread={handleDeleteThread}
      />

      <CartDrawer
        open={cartOpen}
        items={cartItems}
        account={null}
        commissionRatePct={commissionRatePct}
        onClose={() => setCartOpen(false)}
        onUpdateQty={(id, delta) => setCartItems((prev) => updateCartQuantity(prev, id, delta))}
        onRemoveItem={(id) => setCartItems((prev) => prev.filter((i) => i.id !== id))}
        onOrderComplete={handleOrderComplete}
        onOpenOrders={() => setOrdersOpen(true)}
        onSendReceiptViaGmail={handleSendReceiptViaGmail}
      />

      <OrdersModal
        open={ordersOpen}
        orders={orders}
        onSendReceiptViaGmail={handleSendReceiptViaGmail}
        onClose={() => setOrdersOpen(false)}
      />

      <GmailModal
        open={gmailOpen}
        isCheckingAuth={isCheckingAuth}
        needsAuth={needsAuth}
        googleUser={googleUser}
        accessToken={googleAccessToken}
        isLoggingIn={isGoogleLoggingIn}
        authNotice={authNotice}
        initialCompose={gmailInitialCompose}
        onSignIn={async () => {
          await handleGoogleSignIn();
        }}
        onSignOut={handleGoogleSignOut}
        onUnauthorized={handleGoogleUnauthorized}
        onClearInitialCompose={() => setGmailInitialCompose(null)}
        onClose={() => setGmailOpen(false)}
      />

      <CommissionPaymentModal
        open={commissionModalOpen}
        commissionRatePct={commissionRatePct}
        onClose={() => setCommissionModalOpen(false)}
      />

      <ContactsModal
        open={contactsOpen}
        isCheckingAuth={isCheckingAuth}
        needsAuth={needsAuth}
        googleUser={googleUser}
        accessToken={googleAccessToken}
        isLoggingIn={isGoogleLoggingIn}
        authNotice={authNotice}
        onSignIn={async () => {
          await handleGoogleSignIn();
        }}
        onSignOut={handleGoogleSignOut}
        onUnauthorized={handleGoogleUnauthorized}
        onComposeEmail={(contactEmail, contactName) => {
          setContactsOpen(false);
          setGmailInitialCompose({
            to: contactEmail,
            subject: contactName ? `تواصل من DAR AL-TAJ — ${contactName}` : 'تواصل من DAR AL-TAJ',
            body: '',
          });
          setGmailOpen(true);
        }}
        onClose={() => setContactsOpen(false)}
      />
    </div>
  );
}
