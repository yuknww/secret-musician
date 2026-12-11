import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  ChevronRight,
  EyeOff,
  ExternalLink,
  LayoutDashboard,
  Megaphone,
  Plus,
  Search,
  Settings,
  Shuffle,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  AdminOverview,
  AdminPairRow,
  AdminUserDetail,
  AdminUserSummary,
  Exclusion,
  GamePhase,
  RevealMode,
  User,
} from '../../types';
import { api, mediaUrl } from '../../api/client';
import {
  Avatar,
  BottomDock,
  ImageLightbox,
  ModalSheet,
  ProgressRing,
  ToggleSwitch,
} from '../../components/UI';
import { haptic, openExternal } from '../../telegram/webapp';
import { formatShortDate, toLocalDateTimeInput } from '../../utils/format';

type AdminTab = 'overview' | 'users' | 'pairs' | 'settings';
type UserFilter = 'all' | 'not_sent' | 'sent' | 'received';

const ANTI_SPOILER_KEY = 'sm_admin_anti_spoiler';

export function AdminView({
  me,
  onBootstrapRefresh,
  onToast,
}: {
  me: User;
  onBootstrapRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [pairs, setPairs] = useState<AdminPairRow[]>([]);
  const [exclusions, setExclusions] = useState<Exclusion[]>([]);

  const [antiSpoiler, setAntiSpoiler] = useState<boolean>(
    () => localStorage.getItem(ANTI_SPOILER_KEY) !== '0',
  );

  // Users tab state
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [selectedDetail, setSelectedDetail] = useState<AdminUserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [remindText, setRemindText] = useState('');
  const [sendingRemind, setSendingRemind] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  // Pairs / Exclusions tab state
  const [pairsSubTab, setPairsSubTab] = useState<'pairs' | 'exclusions'>('pairs');
  const [addExOpen, setAddExOpen] = useState(false);
  const [exUserA, setExUserA] = useState('');
  const [exUserB, setExUserB] = useState('');
  const [exReason, setExReason] = useState('Супруги');

  // Draw confirm modal
  const [confirmReveal, setConfirmReveal] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [drawModalOpen, setDrawModalOpen] = useState(false);
  const [runningDraw, setRunningDraw] = useState(false);

  // Settings form state
  const [title, setTitle] = useState('');
  const [greeting, setGreeting] = useState('');
  const [budgetMin, setBudgetMin] = useState('');
  const [budgetMax, setBudgetMax] = useState('');
  const [drawAt, setDrawAt] = useState('');
  const [autoDraw, setAutoDraw] = useState(false);
  const [sendDeadline, setSendDeadline] = useState('');
  const [revealAt, setRevealAt] = useState('');
  const [revealMode, setRevealMode] = useState<RevealMode>('date_or_received');
  const [savingSettings, setSavingSettings] = useState(false);

  // Broadcast state
  const [bcAudience, setBcAudience] = useState<'all' | 'not_sent' | 'not_received'>('all');
  const [bcMessage, setBcMessage] = useState('');
  const [sendingBc, setSendingBc] = useState(false);

  const toggleAntiSpoiler = (val: boolean) => {
    setAntiSpoiler(val);
    localStorage.setItem(ANTI_SPOILER_KEY, val ? '1' : '0');
    haptic('select');
  };

  const loadAll = useCallback(async () => {
    try {
      const [ov, us, pr, ex] = await Promise.all([
        api.adminOverview(),
        api.adminUsers(),
        api.adminPairs(),
        api.adminExclusions(),
      ]);
      setOverview(ov);
      setUsers(us || []);
      setPairs(pr || []);
      setExclusions(ex || []);

      const s = ov.settings;
      setTitle(s.title);
      setGreeting(s.greeting);
      setBudgetMin(s.budget_min);
      setBudgetMax(s.budget_max);
      setDrawAt(toLocalDateTimeInput(s.draw_at));
      setAutoDraw(s.auto_draw);
      setSendDeadline(s.send_deadline || '');
      setRevealAt(toLocalDateTimeInput(s.reveal_at));
      setRevealMode(s.reveal_mode);
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Ошибка загрузки админки');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openUserDetail = async (id: number) => {
    setDetailLoading(true);
    setRemindText('');
    try {
      const detail = await api.adminUserDetail(id);
      setSelectedDetail(detail);
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Не удалось загрузить участника');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleReveal = async () => {
    setRevealing(true);
    try {
      await api.adminReveal();
      haptic('success');
      onToast('Конверты открыты для всех');
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Не удалось открыть конверты');
    } finally {
      setConfirmReveal(false);
      setRevealing(false);
      await Promise.all([loadAll(), onBootstrapRefresh()]);
    }
  };

  const handleRunDraw = async () => {
    setRunningDraw(true);
    try {
      const res = await api.adminRunDraw();
      haptic('success');
      setDrawModalOpen(false);
      onToast(`Жеребьёвка проведена! Создано пар: ${res.pairs_count} 🎉`);
      await Promise.all([loadAll(), onBootstrapRefresh()]);
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Ошибка жеребьёвки');
      setDrawModalOpen(false);
      await Promise.all([loadAll(), onBootstrapRefresh()]);
    } finally {
      setRunningDraw(false);
    }
  };

  const handleRemoveUser = async (id: number, name: string) => {
    try {
      await api.adminRemoveUser(id);
      haptic('select');
      setSelectedDetail(null);
      onToast(`Участник ${name} удалён из игры`);
      await Promise.all([loadAll(), onBootstrapRefresh()]);
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Не удалось удалить');
    }
  };

  const handleRemindUser = async (id: number) => {
    setSendingRemind(true);
    try {
      await api.adminRemindUser(id, remindText.trim());
      haptic('success');
      setRemindText('');
      onToast('Напоминание отправлено в Telegram 🔔');
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Ошибка отправки');
    } finally {
      setSendingRemind(false);
    }
  };

  const handleAddExclusion = async () => {
    const a = Number(exUserA);
    const b = Number(exUserB);
    if (!a || !b || a === b) {
      haptic('error');
      onToast('Выбери двух разных участников');
      return;
    }
    try {
      await api.adminAddExclusion({ user_a_id: a, user_b_id: b, reason: exReason.trim() });
      haptic('success');
      setAddExOpen(false);
      setExUserA('');
      setExUserB('');
      onToast('Исключение добавлено ✓');
      await loadAll();
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Не удалось добавить исключение');
    }
  };

  const handleDeleteExclusion = async (id: number) => {
    try {
      await api.adminDeleteExclusion(id);
      haptic('select');
      onToast('Исключение удалено');
      await loadAll();
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Ошибка удаления');
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const toIsoOrNull = (val: string) => (val ? new Date(val).toISOString() : null);
      await api.adminUpdateSettings({
        title: title.trim() || 'Тайный Музыкант',
        greeting: greeting.trim(),
        budget_min: budgetMin.trim(),
        budget_max: budgetMax.trim(),
        draw_at: toIsoOrNull(drawAt),
        auto_draw: autoDraw,
        send_deadline: sendDeadline || null,
        reveal_at: toIsoOrNull(revealAt),
        reveal_mode: revealMode,
      });
      haptic('success');
      onToast('Настройки игры сохранены ✓');
      await Promise.all([loadAll(), onBootstrapRefresh()]);
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Не удалось сохранить настройки');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSendBroadcast = async (
    audienceOverride?: 'all' | 'not_sent' | 'not_received',
    msgOverride?: string,
  ) => {
    const aud = audienceOverride ?? bcAudience;
    const text = (msgOverride ?? bcMessage).trim();
    if (!text) {
      haptic('error');
      onToast('Введи текст рассылки');
      return;
    }
    setSendingBc(true);
    try {
      const res = await api.adminBroadcast(aud, text);
      haptic('success');
      if (!msgOverride) setBcMessage('');
      onToast(`Рассылка отправлена (${res.count} чел.) 📣`);
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Ошибка рассылки');
    } finally {
      setSendingBc(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (userFilter === 'not_sent' && u.outgoing_status !== 'preparing') return false;
      if (userFilter === 'sent' && u.outgoing_status === 'preparing') return false;
      if (userFilter === 'received' && u.incoming_status !== 'received') return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.instrument.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q)
      );
    });
  }, [users, search, userFilter]);

  const giftBadge = (status: string, service?: string) => {
    switch (status) {
      case 'in_transit':
        return {
          text: `🚚 В пути${service ? ` (${service})` : ''}`,
          bg: 'var(--tma-green-soft)',
          color: 'var(--tma-green)',
        };
      case 'at_pvz':
        return {
          text: `✓ На ПВЗ${service ? ` (${service})` : ''}`,
          bg: 'var(--tma-green-soft)',
          color: 'var(--tma-green)',
        };
      case 'received':
        return {
          text: '🎉 Получен',
          bg: 'var(--tma-success-soft)',
          color: 'var(--tma-success)',
        };
      default:
        return {
          text: 'Готовит',
          bg: 'var(--tma-primary-soft)',
          color: 'var(--tma-primary)',
        };
    }
  };

  if (loading || !overview) {
    return (
      <div className="p-6 text-center text-xs" style={{ color: 'var(--tma-text-muted)' }}>
        Загружаем панель организатора...
      </div>
    );
  }

  const registration = overview.settings.phase === 'registration';
  const manualReveal = overview.settings.phase === 'active' && overview.settings.reveal_mode === 'manual';
  const phaseLabels: Record<GamePhase, string> = {
    registration: 'Регистрация',
    active: 'Игра идёт',
    revealed: 'Раскрытие',
  };

  return (
    <div className="pb-24 animate-view">
      {/* OVERVIEW TAB */}
      {tab === 'overview' && (
        <div className="p-4 space-y-4">
          {/* Phase Hero */}
          <div
            className="rounded-3xl p-4 text-white space-y-3 shadow-lg"
            style={{ background: 'linear-gradient(135deg, #167A4C 0%, #1F9D63 60%, #2CB978 100%)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-white/80 font-medium">Текущий этап игры</div>
                <div className="text-xl font-bold mt-0.5">
                  {phaseLabels[overview.settings.phase]}
                </div>
              </div>
              <div className="text-right">
                <div className="text-2xl font-bold leading-none">{overview.total_users}</div>
                <div className="text-xs text-white/80 mt-0.5">участников</div>
              </div>
            </div>

            {registration && overview.settings.auto_draw && (
              <div className="text-xs">
                Автожеребьёвка · {formatShortDate(overview.settings.draw_at, true)}
              </div>
            )}
            {manualReveal && (
              <button
                className="w-full rounded-xl bg-black/20 py-2 text-sm font-semibold"
                onClick={() => setConfirmReveal(true)}
              >
                Открыть конверты всем
              </button>
            )}
          </div>

          {(overview.draw_pending > 0 || overview.draw_failed > 0) && (
            <div className="tma-card rounded-2xl p-3 text-xs">
              <div className="font-semibold">Уведомления о жеребьёвке</div>
              <p>В очереди — {overview.draw_pending}. Ошибок отправки — {overview.draw_failed}.</p>
              <button className="mt-2 font-semibold" onClick={loadAll}>Обновить</button>
            </div>
          )}

          {/* Dual Progress Rings */}
          <div className="grid grid-cols-2 gap-3">
            <div className="tma-card rounded-3xl p-3.5 flex items-center gap-3">
              <ProgressRing
                value={overview.sent_count}
                total={overview.total_users}
                color="var(--tma-primary)"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold">Отправили</div>
                <div className="text-sm font-bold mt-0.5">
                  {overview.sent_count}/{overview.total_users}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--tma-text-muted)' }}>
                  на ПВЗ: {overview.at_pvz_count}
                </div>
              </div>
            </div>

            <div className="tma-card rounded-3xl p-3.5 flex items-center gap-3">
              <ProgressRing
                value={overview.received_count}
                total={overview.total_users}
                color="var(--tma-green)"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold">Получили</div>
                <div className="text-sm font-bold mt-0.5">
                  {overview.received_count}/{overview.total_users}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--tma-text-muted)' }}>
                  исключ.: {overview.exclusions_cnt}
                </div>
              </div>
            </div>
          </div>

          {/* Anti-Spoiler Toggle */}
          <div className="tma-card rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--tma-green-soft)', color: 'var(--tma-green)' }}
              >
                <EyeOff size={16} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold">Анти-спойлер для админа</div>
                <div className="text-[11px] leading-snug" style={{ color: 'var(--tma-text-muted)' }}>
                  Скрывает имя того, кто дарит подарок тебе
                </div>
              </div>
            </div>
            <ToggleSwitch checked={antiSpoiler} onChange={toggleAntiSpoiler} />
          </div>

          {/* Quick Actions */}
          <div className="tma-grouped-list">
            {registration && (
              <button
                onClick={() => setDrawModalOpen(true)}
                className="tma-grouped-row w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
                    style={{ backgroundColor: 'var(--tma-primary)' }}
                  >
                    <Shuffle size={17} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">Провести жеребьёвку</div>
                    <div
                      className="text-xs truncate"
                      style={{ color: overview.can_draw ? 'var(--tma-green)' : 'var(--tma-ruby)' }}
                    >
                      {overview.can_draw
                        ? `Всё готово · ${overview.total_users} чел., ${overview.exclusions_cnt} исключ.`
                        : overview.draw_error}
                    </div>
                  </div>
                </div>
                <ChevronRight size={16} style={{ color: 'var(--tma-text-muted)' }} />
              </button>
            )}

            <button
              disabled={sendingBc}
              onClick={() =>
                handleSendBroadcast(
                  'not_sent',
                  'Привет! Напоминаем про «Тайного Музыканта» 🎄 Не забудь заказать подарок и отметить отправку в мини-приложении!',
                )
              }
              className="tma-grouped-row w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--tma-green-soft)', color: 'var(--tma-green)' }}
                >
                  <Bell size={17} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold">Напомнить неотправившим</div>
                  <div className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
                    Отправит пуш тем, кто ещё не нажал «Отправил подарок»
                  </div>
                </div>
              </div>
              <ChevronRight size={16} style={{ color: 'var(--tma-text-muted)' }} />
            </button>

            <button
              onClick={() => setTab('users')}
              className="tma-grouped-row w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-text)' }}
                >
                  <Users size={17} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold">Список участников</div>
                  <div className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
                    Анкеты, адреса, статусы подарков и напоминания
                  </div>
                </div>
              </div>
              <ChevronRight size={16} style={{ color: 'var(--tma-text-muted)' }} />
            </button>
          </div>

          <div className="text-center text-[11px]" style={{ color: 'var(--tma-text-muted)' }}>
            Медиахранилище: {overview.media_backend === 'selectel-s3' ? 'Selectel S3 (AVIF)' : 'Локальный диск (AVIF)'}
          </div>
        </div>
      )}

      {/* USERS TAB */}
      {tab === 'users' && (
        <div className="p-4 space-y-3">
          <div className="relative">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--tma-text-muted)' }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="tma-input w-full rounded-2xl pl-9 pr-3.5 py-2.5 text-sm"
              placeholder="Поиск по имени, инструменту, телефону..."
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                ['all', `Все (${users.length})`],
                ['not_sent', 'Не отправили'],
                ['sent', 'Отправили'],
                ['received', 'Получили'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setUserFilter(key)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-colors"
                style={
                  userFilter === key
                    ? { backgroundColor: 'var(--tma-primary)', color: '#fff' }
                    : { backgroundColor: 'var(--tma-surface)', color: 'var(--tma-text-muted)', border: '1px solid var(--tma-border)' }
                }
              >
                {label}
              </button>
            ))}
          </div>

          {filteredUsers.length === 0 ? (
            <div className="tma-card rounded-3xl p-6 text-center text-xs" style={{ color: 'var(--tma-text-muted)' }}>
              Никого не найдено
            </div>
          ) : (
            <div className="tma-grouped-list">
              {filteredUsers.map((u) => {
                const badge = giftBadge(u.outgoing_status, u.delivery_service);
                return (
                  <button
                    key={u.id}
                    onClick={() => openUserDetail(u.id)}
                    className="tma-grouped-row w-full px-3.5 py-3 flex items-center gap-3 text-left"
                  >
                    <Avatar id={u.id} name={u.full_name} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold truncate">{u.full_name}</span>
                        {u.is_admin ? (
                          <span
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded-md"
                            style={{ backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-text-muted)' }}
                          >
                            админ
                          </span>
                        ) : null}
                      </div>
                      <div className="text-xs truncate" style={{ color: 'var(--tma-text-muted)' }}>
                        {u.instrument || u.phone}
                      </div>
                      {overview.settings.phase !== 'registration' ? (
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span
                            className="text-[11px] font-semibold px-2 py-0.5 rounded-md"
                            style={{ backgroundColor: badge.bg, color: badge.color }}
                          >
                            {badge.text}
                          </span>
                          {u.incoming_status === 'received' ? (
                            <span
                              className="text-[11px] font-semibold px-2 py-0.5 rounded-md"
                              style={{ backgroundColor: 'var(--tma-green-soft)', color: 'var(--tma-green)' }}
                            >
                              ✓ Свой получил
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                    <ChevronRight size={16} style={{ color: 'var(--tma-text-muted)' }} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PAIRS & EXCLUSIONS TAB */}
      {tab === 'pairs' && (
        <div className="p-4 space-y-3">
          <div
            className="grid grid-cols-2 p-1 rounded-2xl text-xs font-semibold"
            style={{ backgroundColor: 'var(--tma-surface-2)' }}
          >
            <button
              onClick={() => setPairsSubTab('pairs')}
              className="py-2 rounded-xl transition-all"
              style={
                pairsSubTab === 'pairs'
                  ? { backgroundColor: 'var(--tma-surface)', color: 'var(--tma-text)', boxShadow: 'var(--tma-shadow)' }
                  : { color: 'var(--tma-text-muted)' }
              }
            >
              Пары ({pairs.length})
            </button>
            <button
              onClick={() => setPairsSubTab('exclusions')}
              className="py-2 rounded-xl transition-all"
              style={
                pairsSubTab === 'exclusions'
                  ? { backgroundColor: 'var(--tma-surface)', color: 'var(--tma-text)', boxShadow: 'var(--tma-shadow)' }
                  : { color: 'var(--tma-text-muted)' }
              }
            >
              Исключения ({exclusions.length})
            </button>
          </div>

          {pairsSubTab === 'pairs' ? (
            <div className="space-y-3">
              <div className="tma-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="text-xs font-semibold flex items-center gap-2">
                  <EyeOff size={15} style={{ color: 'var(--tma-green)' }} />
                  <span>Анти-спойлер (скрыть моего дарителя)</span>
                </div>
                <ToggleSwitch checked={antiSpoiler} onChange={toggleAntiSpoiler} />
              </div>

              {pairs.length === 0 ? (
                <div className="tma-card rounded-3xl p-6 text-center space-y-3">
                  <div className="text-2xl">🎲</div>
                  <div className="text-sm font-semibold">Жеребьёвка ещё не проведена</div>
                  <p className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
                    Добавь семейные исключения, если нужно, а затем запускай распределение пар.
                  </p>
                  {registration && <button
                    onClick={() => setDrawModalOpen(true)}
                    className="tma-btn-primary px-5 py-2.5 rounded-2xl text-xs font-semibold"
                  >
                    Провести жеребьёвку
                  </button>}
                </div>
              ) : (
                <div className="tma-grouped-list">
                  {pairs.map((row) => {
                    const hideGiver = antiSpoiler && row.recipient_id === me.id;
                    const badge = giftBadge(row.gift_status, row.delivery_service);
                    return (
                      <div key={row.assignment_id} className="tma-grouped-row px-3.5 py-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 font-semibold truncate">
                            <span className={hideGiver ? 'spoiler-blur' : ''}>
                              {hideGiver ? 'Скрытый участник' : row.giver_name}
                            </span>{' '}
                            <span style={{ color: 'var(--tma-text-muted)' }}>→</span>{' '}
                            <span>{row.recipient_name}</span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-[11px] font-semibold px-2 py-0.5 rounded-md"
                            style={{ backgroundColor: badge.bg, color: badge.color }}
                          >
                            {badge.text}
                          </span>
                          {row.delivery_code ? (
                            <span className="text-[11px] font-mono" style={{ color: 'var(--tma-text-muted)' }}>
                              {row.delivery_code}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs leading-snug" style={{ color: 'var(--tma-text-muted)' }}>
                  Участники в паре исключений не выпадут друг другу (в обе стороны).
                </p>
                {registration && <button
                  onClick={() => setAddExOpen(true)}
                  className="tma-btn-primary px-3 py-2 rounded-xl text-xs font-semibold shrink-0 inline-flex items-center gap-1"
                >
                  <Plus size={14} />
                  Добавить
                </button>}
              </div>

              {exclusions.length === 0 ? (
                <div className="tma-card rounded-3xl p-6 text-center text-xs" style={{ color: 'var(--tma-text-muted)' }}>
                  Исключений пока нет
                </div>
              ) : (
                <div className="tma-grouped-list">
                  {exclusions.map((ex) => (
                    <div
                      key={ex.id}
                      className="tma-grouped-row px-3.5 py-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          {ex.user_a_name} ⇄ {ex.user_b_name}
                        </div>
                        {ex.reason ? (
                          <div className="text-[11px]" style={{ color: 'var(--tma-text-muted)' }}>
                            {ex.reason}
                          </div>
                        ) : null}
                      </div>
                      {registration && <button
                        onClick={() => handleDeleteExclusion(ex.id)}
                        className="p-1.5 rounded-lg"
                        style={{ color: 'var(--tma-ruby)' }}
                        aria-label="Удалить исключение"
                      >
                        <Trash2 size={15} />
                      </button>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SETTINGS & BROADCAST TAB */}
      {tab === 'settings' && (
        <div className="p-4 space-y-4">
          <div className="tma-card rounded-3xl p-4 space-y-3.5">
            <h3 className="text-sm font-bold">Настройки игры</h3>

            <div>
              <label className="block text-xs font-semibold mb-1">Название</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Приветствие на главном экране</label>
              <textarea
                rows={2}
                value={greeting}
                onChange={(e) => setGreeting(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold mb-1">Бюджет от (₽)</label>
                <input
                  type="text"
                  value={budgetMin}
                  onChange={(e) => setBudgetMin(e.target.value)}
                  className="tma-input w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Бюджет до (₽)</label>
                <input
                  type="text"
                  value={budgetMax}
                  onChange={(e) => setBudgetMax(e.target.value)}
                  className="tma-input w-full rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Дата и время жеребьёвки</label>
              <input
                type="datetime-local"
                value={drawAt}
                onChange={(e) => setDrawAt(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-2 py-1">
              <div>
                <div className="text-xs font-semibold">Авто-жеребьёвка по таймеру</div>
                <div className="text-[11px]" style={{ color: 'var(--tma-text-muted)' }}>
                  Автоматически перемешает участников в указанное время
                </div>
              </div>
              <ToggleSwitch checked={autoDraw} onChange={setAutoDraw} />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Дедлайн отправки подарка</label>
              <input
                type="date"
                value={sendDeadline}
                onChange={(e) => setSendDeadline(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Дата раскрытия имён</label>
              <input
                type="datetime-local"
                value={revealAt}
                onChange={(e) => setRevealAt(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Когда открывать конверт</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['date_or_received', 'Дата или получение'],
                    ['date', 'Только по дате'],
                    ['received', 'После получения'],
                    ['manual', 'Вручную админом'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setRevealMode(mode)}
                    className="py-2 px-2.5 rounded-xl text-xs font-semibold"
                    style={
                      revealMode === mode
                        ? { backgroundColor: 'var(--tma-green)', color: '#fff' }
                        : { backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-text-muted)' }
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <button
              disabled={savingSettings}
              onClick={handleSaveSettings}
              className="tma-btn-green w-full py-3 rounded-2xl text-sm font-semibold"
            >
              {savingSettings ? 'Сохраняем...' : 'Сохранить настройки'}
            </button>
          </div>

          {/* Telegram Broadcast */}
          <div className="tma-card rounded-3xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Megaphone size={16} style={{ color: 'var(--tma-primary)' }} />
              <h3 className="text-sm font-bold">Рассылка в Telegram</h3>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['all', 'Всем'],
                  ['not_sent', 'Не отправили'],
                  ['not_received', 'Не получили'],
                ] as const
              ).map(([aud, label]) => (
                <button
                  key={aud}
                  type="button"
                  onClick={() => setBcAudience(aud)}
                  className="py-2 rounded-xl text-xs font-semibold"
                  style={
                    bcAudience === aud
                      ? { backgroundColor: 'var(--tma-primary)', color: '#fff' }
                      : { backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-text-muted)' }
                  }
                >
                  {label}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              value={bcMessage}
              onChange={(e) => setBcMessage(e.target.value)}
              className="tma-input w-full rounded-xl px-3 py-2 text-xs"
              placeholder="Текст сообщения, которое бот отправит выбранным участникам..."
            />

            <button
              disabled={sendingBc}
              onClick={() => handleSendBroadcast()}
              className="tma-btn-primary w-full py-3 rounded-2xl text-sm font-semibold"
            >
              {sendingBc ? 'Отправляем...' : 'Отправить рассылку 📣'}
            </button>
          </div>
        </div>
      )}

      {/* USER DETAIL MODAL */}
      <ModalSheet open={Boolean(selectedDetail) || detailLoading} onClose={() => setSelectedDetail(null)}>
        {detailLoading || !selectedDetail ? (
          <div className="py-8 text-center text-xs" style={{ color: 'var(--tma-text-muted)' }}>
            Загружаем карточку участника...
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="flex items-center gap-3">
              <Avatar id={selectedDetail.user.id} name={selectedDetail.user.full_name} size="lg" />
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold truncate">{selectedDetail.user.full_name}</h3>
                <div className="text-xs truncate" style={{ color: 'var(--tma-text-muted)' }}>
                  {[
                    selectedDetail.user.username ? `@${selectedDetail.user.username}` : '',
                    selectedDetail.user.instrument,
                    selectedDetail.user.clothing_size && selectedDetail.user.clothing_size !== '—'
                      ? `Размер ${selectedDetail.user.clothing_size}`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
              <button
                onClick={() => setSelectedDetail(null)}
                className="text-xs font-medium"
                style={{ color: 'var(--tma-green)' }}
              >
                Закрыть
              </button>
            </div>

            {/* Assignments Info */}
            {selectedDetail.outgoing || selectedDetail.incoming ? (
              <div
                className="rounded-2xl p-3 space-y-2 text-xs"
                style={{ backgroundColor: 'var(--tma-surface-2)' }}
              >
                {selectedDetail.outgoing ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--tma-text-muted)' }}>Дарит →</span>
                      <span className="font-bold">
                        {antiSpoiler && selectedDetail.outgoing.recipient_id === me.id
                          ? 'Скрыто анти-спойлером'
                          : selectedDetail.gifts_to_name}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: 'var(--tma-text-muted)' }}>Статус отправки</span>
                      <span className="font-semibold" style={{ color: 'var(--tma-green)' }}>
                        {giftBadge(
                          selectedDetail.outgoing.gift_status,
                          selectedDetail.outgoing.delivery_service,
                        ).text}
                      </span>
                    </div>
                    {selectedDetail.outgoing.delivery_code ? (
                      <div className="flex items-center justify-between gap-2">
                        <span style={{ color: 'var(--tma-text-muted)' }}>Код ПВЗ</span>
                        <span className="font-mono font-semibold">
                          {selectedDetail.outgoing.delivery_code}
                        </span>
                      </div>
                    ) : null}
                    {selectedDetail.outgoing.delivery_photo_key ? (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxSrc(mediaUrl(selectedDetail.outgoing!.delivery_photo_key))
                          }
                          className="block rounded-xl overflow-hidden bg-white border"
                          style={{ borderColor: 'var(--tma-border)' }}
                        >
                          <img
                            src={mediaUrl(selectedDetail.outgoing.delivery_photo_key)}
                            alt="Штрихкод"
                            className="max-h-36 object-contain"
                          />
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {selectedDetail.incoming ? (
                  <div className="pt-2 border-t flex items-center justify-between gap-2" style={{ borderColor: 'var(--tma-border)' }}>
                    <span style={{ color: 'var(--tma-text-muted)' }}>Получает ←</span>
                    <span
                      className={`font-bold ${
                        antiSpoiler && selectedDetail.user.id === me.id ? 'spoiler-blur' : ''
                      }`}
                    >
                      {antiSpoiler && selectedDetail.user.id === me.id
                        ? 'Скрыто анти-спойлером'
                        : selectedDetail.receives_from_name}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Contact & Delivery */}
            <div className="tma-grouped-list text-xs">
              <div className="tma-grouped-row px-3.5 py-2.5">
                <div style={{ color: 'var(--tma-text-muted)' }}>Номер телефона</div>
                <div className="font-semibold mt-0.5">{selectedDetail.user.phone || '—'}</div>
              </div>
              <div className="tma-grouped-row px-3.5 py-2.5">
                <div style={{ color: 'var(--tma-text-muted)' }}>Адрес проживания</div>
                <div className="font-medium mt-0.5">{selectedDetail.user.home_address || '—'}</div>
              </div>
              {selectedDetail.user.pvz_addresses ? (
                <div className="tma-grouped-row px-3.5 py-2.5">
                  <div style={{ color: 'var(--tma-text-muted)' }}>Удобные ПВЗ</div>
                  <div className="font-medium mt-0.5 whitespace-pre-line">
                    {selectedDetail.user.pvz_addresses}
                  </div>
                </div>
              ) : null}
              <div className="tma-grouped-row px-3.5 py-2.5">
                <div style={{ color: 'var(--tma-text-muted)' }}>Пожелания</div>
                <div className="mt-0.5 whitespace-pre-line">{selectedDetail.user.wishes || '—'}</div>
              </div>
              {selectedDetail.user.anti_wishes ? (
                <div className="tma-grouped-row px-3.5 py-2.5">
                  <div className="font-semibold" style={{ color: 'var(--tma-ruby)' }}>
                    Чего НЕ дарить
                  </div>
                  <div className="mt-0.5 whitespace-pre-line">{selectedDetail.user.anti_wishes}</div>
                </div>
              ) : null}
            </div>

            {/* Wishlist */}
            {selectedDetail.wishlist && selectedDetail.wishlist.length > 0 ? (
              <div className="space-y-1.5">
                <div className="text-xs font-bold px-1">
                  Вишлист ({selectedDetail.wishlist.length})
                </div>
                {selectedDetail.wishlist.map((w) => (
                  <button
                    key={w.id}
                    onClick={() => openExternal(w.url)}
                    className="w-full text-left rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs"
                    style={{ backgroundColor: 'var(--tma-surface-2)' }}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{w.title}</div>
                      <div style={{ color: 'var(--tma-text-muted)' }}>
                        {[w.store, w.price].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    <ExternalLink size={13} style={{ color: 'var(--tma-green)' }} />
                  </button>
                ))}
              </div>
            ) : null}

            {/* Personal Reminder */}
            <div className="space-y-2 pt-1">
              <input
                type="text"
                value={remindText}
                onChange={(e) => setRemindText(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2 text-xs"
                placeholder="Своё напоминание (или оставь пустым для стандартного)"
              />
              <div className="flex gap-2">
                <button
                  disabled={sendingRemind}
                  onClick={() => handleRemindUser(selectedDetail.user.id)}
                  className="tma-btn-green flex-1 py-2.5 rounded-xl text-xs font-semibold"
                >
                  {sendingRemind ? 'Отправляем...' : '🔔 Напомнить в ТГ'}
                </button>
                {overview.settings.phase === 'registration' ? (
                  <button
                    onClick={() =>
                      handleRemoveUser(selectedDetail.user.id, selectedDetail.user.full_name)
                    }
                    className="px-3.5 py-2.5 rounded-xl text-xs font-semibold"
                    style={{ backgroundColor: 'var(--tma-ruby-soft)', color: 'var(--tma-ruby)' }}
                  >
                    Удалить
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        )}
      </ModalSheet>

      {/* ADD EXCLUSION MODAL */}
      <ModalSheet open={addExOpen && registration} onClose={() => setAddExOpen(false)}>
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">Новое исключение</h3>
            <button onClick={() => setAddExOpen(false)} className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
              Отмена
            </button>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Первый участник</label>
            <select
              value={exUserA}
              onChange={(e) => setExUserA(e.target.value)}
              className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
            >
              <option value="">Выбери участника...</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Второй участник</label>
            <select
              value={exUserB}
              onChange={(e) => setExUserB(e.target.value)}
              className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
            >
              <option value="">Выбери участника...</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Причина (для себя)</label>
            <input
              type="text"
              value={exReason}
              onChange={(e) => setExReason(e.target.value)}
              className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
              placeholder="Например: Супруги / Брат и сестра"
            />
          </div>
          <button
            onClick={handleAddExclusion}
            className="tma-btn-primary w-full py-3 rounded-2xl text-sm font-semibold"
          >
            Добавить исключение
          </button>
        </div>
      </ModalSheet>

      <ModalSheet open={confirmReveal && manualReveal} onClose={() => setConfirmReveal(false)}>
        <div className="space-y-4">
          <h3 className="text-base font-bold">Раскрыть имена дарителей?</h3>
          <p className="text-sm">Все участники смогут открыть конверты. Отменить раскрытие нельзя.</p>
          <div className="flex gap-2">
            <button className="tma-btn-secondary flex-1 py-3 rounded-xl" onClick={() => setConfirmReveal(false)}>Отмена</button>
            <button className="tma-btn-primary flex-1 py-3 rounded-xl" disabled={revealing} onClick={handleReveal}>Открыть всем</button>
          </div>
        </div>
      </ModalSheet>

      {/* RUN DRAW CONFIRM MODAL */}
      <ModalSheet open={drawModalOpen && registration} onClose={() => setDrawModalOpen(false)}>
        <div className="space-y-3.5">
          <h3 className="text-base font-bold">Провести жеребьёвку сейчас?</h3>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--tma-text-muted)' }}>
            Участников: <b>{overview.total_users}</b>, исключений: <b>{overview.exclusions_cnt}</b>.
            {' '}Регистрация закроется, и бот начнёт отправлять результаты. Повторить жеребьёвку нельзя.
          </p>
          {overview.settings.draw_at ? (
            <div className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
              Запланированная дата: {formatShortDate(overview.settings.draw_at, true)}
            </div>
          ) : null}
          {!overview.can_draw ? (
            <div
              className="rounded-2xl p-3 text-xs font-medium"
              style={{ backgroundColor: 'var(--tma-ruby-soft)', color: 'var(--tma-ruby)' }}
            >
              {overview.draw_error}
            </div>
          ) : null}
          <div className="flex gap-2">
            <button
              onClick={() => setDrawModalOpen(false)}
              className="tma-btn-secondary flex-1 py-3 rounded-2xl text-xs font-semibold"
            >
              Отмена
            </button>
            <button
              disabled={!overview.can_draw || runningDraw}
              onClick={handleRunDraw}
              className="tma-btn-primary flex-1 py-3 rounded-2xl text-xs font-semibold"
            >
              {runningDraw ? 'Перемешиваем...' : 'Запустить 🎲'}
            </button>
          </div>
        </div>
      </ModalSheet>

      {/* Admin Bottom Dock */}
      <BottomDock
        tabs={[
          {
            key: 'overview',
            label: 'Обзор',
            icon: <LayoutDashboard size={19} />,
            active: tab === 'overview',
            onClick: () => setTab('overview'),
          },
          {
            key: 'users',
            label: 'Участники',
            icon: <Users size={19} />,
            active: tab === 'users',
            onClick: () => setTab('users'),
          },
          {
            key: 'pairs',
            label: 'Пары',
            icon: <Shuffle size={19} />,
            active: tab === 'pairs',
            onClick: () => setTab('pairs'),
          },
          {
            key: 'settings',
            label: 'Настройки',
            icon: <Settings size={19} />,
            active: tab === 'settings',
            onClick: () => setTab('settings'),
          },
        ]}
      />
      <ImageLightbox
        src={lightboxSrc}
        alt="Штрихкод ПВЗ"
        onClose={() => setLightboxSrc(null)}
      />
    </div>
  );
}
