import { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Gift,
  MessageCircle,
  Moon,
  Music2,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import type { BootstrapResponse, ChatChannel, ChatMessage } from './types';
import {
  api,
  getDevTelegramId,
  setDevTelegramId,
  useGameWebSocket,
  type WsEvent,
} from './api/client';
import {
  getInitialColorScheme,
  getTelegramWebApp,
  haptic,
  initTelegramApp,
  isInsideTelegram,
  syncTelegramChrome,
} from './telegram/webapp';
import { BottomDock, Toast } from './components/UI';
import { WelcomeScreen } from './screens/WelcomeScreen';
import { OnboardingWizard } from './screens/OnboardingWizard';
import { WaitingScreen } from './screens/WaitingScreen';
import { WishlistScreen } from './screens/WishlistScreen';
import { ProfileEditScreen } from './screens/ProfileEditScreen';
import { ActiveHomeScreen } from './screens/ActiveHomeScreen';
import { ChatsScreen } from './screens/ChatsScreen';
import { RevealScreen } from './screens/RevealScreen';
import { AdminView } from './screens/admin/AdminView';

type UserTab = 'home' | 'chats' | 'wishlist' | 'profile' | 'reveal';

function parseInitialQuery(): { mode: 'user' | 'admin'; tab: UserTab; chatChannel: ChatChannel } {
  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get('tab') || '';
  if (tabParam === 'admin') return { mode: 'admin', tab: 'home', chatChannel: 'recipient' };
  if (tabParam === 'chat_santa') return { mode: 'user', tab: 'chats', chatChannel: 'santa' };
  if (tabParam === 'chat_recipient' || tabParam === 'chats') {
    return { mode: 'user', tab: 'chats', chatChannel: 'recipient' };
  }
  if (tabParam === 'wishlist') return { mode: 'user', tab: 'wishlist', chatChannel: 'recipient' };
  if (tabParam === 'profile') return { mode: 'user', tab: 'profile', chatChannel: 'recipient' };
  if (tabParam === 'reveal') return { mode: 'user', tab: 'reveal', chatChannel: 'recipient' };
  return { mode: 'user', tab: 'home', chatChannel: 'recipient' };
}

export function App() {
  const initial = parseInitialQuery();

  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialColorScheme);
  const [data, setData] = useState<BootstrapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<'user' | 'admin'>(initial.mode);
  const [userTab, setUserTab] = useState<UserTab>(initial.tab);
  const [chatChannel, setChatChannel] = useState<ChatChannel>(initial.chatChannel);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [addWishlistOpen, setAddWishlistOpen] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const [devId, setDevId] = useState(getDevTelegramId);
  const [connectionVersion, setConnectionVersion] = useState(0);
  const [incomingChatEvt, setIncomingChatEvt] = useState<{
    channel: ChatChannel;
    message: ChatMessage;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Sync Telegram WebApp theme
  useEffect(() => {
    initTelegramApp(theme);
    const tg = getTelegramWebApp();
    if (!tg?.onEvent) return;
    const onThemeChanged = () => {
      const next = tg.colorScheme === 'dark' ? 'dark' : 'light';
      setTheme(next);
      syncTelegramChrome(next);
    };
    tg.onEvent('themeChanged', onThemeChanged);
    return () => tg.offEvent?.('themeChanged', onThemeChanged);
  }, []);

  useEffect(() => {
    syncTelegramChrome(theme);
  }, [theme]);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await api.bootstrap();
      setData(res);
      setError(null);
      if (!res.me.is_admin && mode === 'admin') {
        setMode('user');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось подключиться к серверу');
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap, devId]);

  // Real-time WebSocket handler
  const handleWsEvent = useCallback(
    (evt: WsEvent) => {
      if (evt.type === 'connected') {
        setConnectionVersion((v) => v + 1);
        loadBootstrap();
      } else if (evt.type === 'chat_message' && evt.channel && evt.payload) {
        const msg = evt.payload as ChatMessage;
        setIncomingChatEvt({ channel: evt.channel, message: msg });
        if (msg.sender_role === (evt.channel === 'recipient' ? 'giver' : 'recipient')) return;
        setData((prev) => {
          if (!prev) return prev;
          // If user isn't currently viewing this exact channel, bump unread counter
          const viewingThisChannel =
            mode === 'user' && userTab === 'chats' && chatChannel === evt.channel;
          if (viewingThisChannel) return prev;
          return {
            ...prev,
            unread: {
              ...prev.unread,
              [evt.channel!]: (prev.unread[evt.channel!] || 0) + 1,
            },
          };
        });
        if (!(mode === 'user' && userTab === 'chats' && chatChannel === evt.channel)) {
          showToast('Новое сообщение в анонимном чате 💬');
        }
      } else if (evt.type === 'gift_updated') {
        loadBootstrap();
        showToast('Статус подарка обновился 🎁');
      } else if (evt.type === 'recipient_updated') {
        loadBootstrap();
        showToast('Твой получатель обновил анкету или вишлист 🔔');
      } else if (evt.type === 'phase_changed') {
        loadBootstrap();
        showToast('Этап игры обновился 🎄');
      }
    },
    [mode, userTab, chatChannel, loadBootstrap, showToast],
  );

  useGameWebSocket(Boolean(data), handleWsEvent);

  const handleLeaveGame = async () => {
    try {
      await api.leaveGame();
      haptic('select');
      setShowOnboarding(false);
      showToast('Ты вышел(ла) из игры');
      await loadBootstrap();
    } catch (e) {
      haptic('error');
      showToast(e instanceof Error ? e.message : 'Не удалось выйти из игры');
    }
  };

  const handleReadChannel = useCallback((ch: ChatChannel) => {
    setData((prev) => {
      if (!prev || prev.unread[ch] === 0) return prev;
      return { ...prev, unread: { ...prev.unread, [ch]: 0 } };
    });
  }, []);

  const insideTG = isInsideTelegram();

  return (
    <div className={`${theme === 'dark' ? 'tma-dark' : 'tma-light'} tma-shell min-h-dvh`}>
      <Toast message={toast} />

      {/* Local Dev Bar (only shown outside Telegram WebApp) */}
      {!insideTG ? (
        <div
          className="px-3 py-1.5 border-b text-[11px] flex items-center justify-between gap-2"
          style={{ backgroundColor: 'var(--tma-surface)', borderColor: 'var(--tma-border)' }}
        >
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <span className="font-semibold shrink-0" style={{ color: 'var(--tma-text-muted)' }}>
              DEV:
            </span>
            {[
              ['100001', 'Админ'],
              ['100002', 'Игрок 2'],
              ['100003', 'Игрок 3'],
              ['100004', 'Игрок 4'],
            ].map(([id, label]) => (
              <button
                key={id}
                onClick={() => {
                  setDevTelegramId(id);
                  setDevId(id);
                  setShowOnboarding(false);
                  setLoading(true);
                }}
                className="px-2 py-0.5 rounded-md font-semibold shrink-0"
                style={
                  devId === id
                    ? { backgroundColor: 'var(--tma-green)', color: '#fff' }
                    : { backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-text-muted)' }
                }
              >
                {label}
              </button>
            ))}
          </div>
          <button
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            className="p-1 rounded-lg shrink-0"
            style={{ backgroundColor: 'var(--tma-surface-2)' }}
            aria-label="Переключить тему"
          >
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
          </button>
        </div>
      ) : null}

      {/* Main Content Container */}
      <div className="w-full max-w-md mx-auto min-h-dvh flex flex-col">
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 gap-3">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center text-white animate-pulse"
              style={{ backgroundColor: 'var(--tma-primary)' }}
            >
              <Music2 size={24} />
            </div>
            <div className="text-xs font-medium" style={{ color: 'var(--tma-text-muted)' }}>
              Загружаем Тайного Музыканта...
            </div>
          </div>
        ) : error || !data ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <div className="text-3xl">🎄</div>
            <div className="text-base font-bold">Не удалось открыть приложение</div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--tma-text-muted)' }}>
              {error || 'Проверь подключение к сети и попробуй снова'}
            </p>
            <button
              onClick={() => {
                setLoading(true);
                loadBootstrap();
              }}
              className="tma-btn-primary px-5 py-2.5 rounded-2xl text-xs font-semibold"
            >
              Повторить
            </button>
          </div>
        ) : (
          <>
            {/* Compact Sticky Header */}
            <header
              className="sticky top-0 z-20 px-4 py-2.5 border-b flex items-center justify-between gap-2"
              style={{
                backgroundColor: 'var(--tma-header)',
                backdropFilter: 'blur(14px)',
                WebkitBackdropFilter: 'blur(14px)',
                borderColor: 'var(--tma-border)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className="w-7 h-7 rounded-xl flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: 'var(--tma-primary)' }}
                >
                  <Music2 size={15} />
                </div>
                <span className="text-sm font-bold truncate">{data.settings.title}</span>
              </div>

              {data.me.is_admin ? (
                <div
                  className="flex p-0.5 rounded-xl text-xs font-semibold shrink-0"
                  style={{ backgroundColor: 'var(--tma-surface-2)' }}
                >
                  <button
                    onClick={() => {
                      haptic('select');
                      setMode('user');
                    }}
                    className="px-2.5 py-1 rounded-lg transition-all"
                    style={
                      mode === 'user'
                        ? { backgroundColor: 'var(--tma-surface)', color: 'var(--tma-text)', boxShadow: 'var(--tma-shadow)' }
                        : { color: 'var(--tma-text-muted)' }
                    }
                  >
                    Игра
                  </button>
                  <button
                    onClick={() => {
                      haptic('select');
                      setMode('admin');
                    }}
                    className="px-2.5 py-1 rounded-lg transition-all inline-flex items-center gap-1"
                    style={
                      mode === 'admin'
                        ? { backgroundColor: 'var(--tma-green)', color: '#fff' }
                        : { color: 'var(--tma-text-muted)' }
                    }
                  >
                    <ShieldCheck size={12} />
                    Админ
                  </button>
                </div>
              ) : null}
            </header>

            {/* ADMIN MODE */}
            {mode === 'admin' && data.me.is_admin ? (
              <AdminView
                key={data.settings.phase}
                me={data.me}
                onBootstrapRefresh={loadBootstrap}
                onToast={showToast}
              />
            ) : !data.me.is_registered ? (
              /* UNREGISTERED USER FLOW */
              showOnboarding && data.settings.phase === 'registration' ? (
                <OnboardingWizard
                  initialUser={data.me}
                  onBackToWelcome={() => setShowOnboarding(false)}
                  onDone={async () => {
                    setShowOnboarding(false);
                    setUserTab('home');
                    await loadBootstrap();
                  }}
                  onToast={showToast}
                />
              ) : (
                <WelcomeScreen
                  settings={data.settings}
                  canRegister={data.settings.phase === 'registration'}
                  onStart={() => {
                    haptic('light');
                    setShowOnboarding(true);
                  }}
                />
              )
            ) : data.settings.phase === 'registration' ? (
              /* PRE-DRAW REGISTERED FLOW */
              <>
                {userTab === 'wishlist' ? (
                  <WishlistScreen
                    items={data.my_wishlist}
                    isPostDraw={false}
                    addModalOpen={addWishlistOpen}
                    setAddModalOpen={setAddWishlistOpen}
                    onRefresh={loadBootstrap}
                    onToast={showToast}
                  />
                ) : userTab === 'profile' ? (
                  <ProfileEditScreen
                    user={data.me}
                    isPostDraw={false}
                    onSaved={loadBootstrap}
                    onToast={showToast}
                  />
                ) : (
                  <WaitingScreen
                    settings={data.settings}
                    wishlist={data.my_wishlist}
                    participants={data.participants_preview}
                    onOpenWishlist={() => setUserTab('wishlist')}
                    onAddWishlist={() => {
                      setUserTab('wishlist');
                      setAddWishlistOpen(true);
                    }}
                    onEditProfile={() => setUserTab('profile')}
                    onLeaveGame={handleLeaveGame}
                  />
                )}

                <BottomDock
                  tabs={[
                    {
                      key: 'home',
                      label: 'Ожидание',
                      icon: <Clock size={19} />,
                      active: userTab !== 'wishlist' && userTab !== 'profile',
                      onClick: () => setUserTab('home'),
                    },
                    {
                      key: 'wishlist',
                      label: 'Вишлист',
                      icon: <Star size={19} />,
                      active: userTab === 'wishlist',
                      onClick: () => setUserTab('wishlist'),
                    },
                    {
                      key: 'profile',
                      label: 'Анкета',
                      icon: <UserIcon size={19} />,
                      active: userTab === 'profile',
                      onClick: () => setUserTab('profile'),
                    },
                  ]}
                />
              </>
            ) : (
              /* POST-DRAW ACTIVE / REVEALED FLOW */
              <>
                {userTab === 'chats' ? (
                  <ChatsScreen
                    connectionVersion={connectionVersion}
                    channel={chatChannel}
                    onChangeChannel={setChatChannel}
                    outgoing={data.outgoing}
                    unread={data.unread}
                    incomingEvent={incomingChatEvt}
                    onReadChannel={handleReadChannel}
                    onToast={showToast}
                  />
                ) : userTab === 'wishlist' ? (
                  <WishlistScreen
                    items={data.my_wishlist}
                    isPostDraw={true}
                    addModalOpen={addWishlistOpen}
                    setAddModalOpen={setAddWishlistOpen}
                    onRefresh={loadBootstrap}
                    onToast={showToast}
                  />
                ) : userTab === 'profile' ? (
                  <ProfileEditScreen
                    user={data.me}
                    isPostDraw={true}
                    onSaved={loadBootstrap}
                    onToast={showToast}
                  />
                ) : userTab === 'reveal' ? (
                  <RevealScreen
                    userId={data.me.id}
                    settings={data.settings}
                    canReveal={data.can_reveal}
                    revealedSanta={data.revealed_santa}
                    outgoing={data.outgoing}
                    onRefresh={loadBootstrap}
                    onToast={showToast}
                  />
                ) : (
                  <ActiveHomeScreen
                    settings={data.settings}
                    outgoing={data.outgoing}
                    incoming={data.incoming}
                    canReveal={data.can_reveal}
                    onOpenChat={(ch) => {
                      setChatChannel(ch);
                      setUserTab('chats');
                    }}
                    onOpenReveal={() => setUserTab('reveal')}
                    onRefresh={loadBootstrap}
                    onToast={showToast}
                  />
                )}

                <BottomDock
                  tabs={[
                    {
                      key: 'home',
                      label: 'Подарок',
                      icon: <Gift size={19} />,
                      active: userTab === 'home',
                      onClick: () => setUserTab('home'),
                    },
                    {
                      key: 'chats',
                      label: 'Чаты',
                      icon: <MessageCircle size={19} />,
                      badge: (data.unread.recipient || 0) + (data.unread.santa || 0),
                      active: userTab === 'chats',
                      onClick: () => setUserTab('chats'),
                    },
                    {
                      key: 'wishlist',
                      label: 'Вишлист',
                      icon: <Star size={19} />,
                      active: userTab === 'wishlist',
                      onClick: () => setUserTab('wishlist'),
                    },
                    {
                      key: 'profile',
                      label: 'Анкета',
                      icon: <UserIcon size={19} />,
                      active: userTab === 'profile',
                      onClick: () => setUserTab('profile'),
                    },
                    {
                      key: 'reveal',
                      label: 'Конверт',
                      icon: <Sparkles size={19} />,
                      badge: data.can_reveal ? 1 : 0,
                      active: userTab === 'reveal',
                      onClick: () => setUserTab('reveal'),
                    },
                  ]}
                />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
