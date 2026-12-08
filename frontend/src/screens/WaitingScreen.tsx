import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { GameSettings, ParticipantPreview, WishlistItem } from '../types';
import { Avatar, ModalSheet } from '../components/UI';
import { formatDateOnly, formatShortDate } from '../utils/format';

function computeCountdown(iso: string | null) {
  if (!iso) return null;
  const diff = Math.max(0, new Date(iso).getTime() - Date.now());
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return { d: pad(d), h: pad(h), m: pad(m), s: pad(s) };
}

export function WaitingScreen({
  settings,
  wishlist,
  participants,
  onOpenWishlist,
  onAddWishlist,
  onEditProfile,
  onLeaveGame,
}: {
  settings: GameSettings;
  wishlist: WishlistItem[];
  participants: ParticipantPreview[];
  onOpenWishlist: () => void;
  onAddWishlist: () => void;
  onEditProfile: () => void;
  onLeaveGame: () => void;
}) {
  const [countdown, setCountdown] = useState(() => computeCountdown(settings.draw_at));
  const [rosterOpen, setRosterOpen] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);

  useEffect(() => {
    setCountdown(computeCountdown(settings.draw_at));
    const timer = window.setInterval(() => {
      setCountdown(computeCountdown(settings.draw_at));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [settings.draw_at]);

  return (
    <div className="p-4 pb-24 space-y-4 animate-view">
      {/* Visual Countdown Hero (clean cartoon art without 'Ты участвуешь' badge) */}
      <div
        className="rounded-3xl overflow-hidden relative shadow-lg"
        style={{ border: '1px solid var(--tma-border)' }}
      >
        <div className="relative h-56 w-full">
          <img
            src="/assets/waiting.webp"
            alt="Ожидание жеребьёвки"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#081518] via-[#081518]/30 to-transparent" />

          <div className="absolute inset-x-3 bottom-3 space-y-2">
            <div className="flex items-center justify-between px-1 text-xs text-white/95">
              <span className="font-medium">До жеребьёвки</span>
              <span className="text-[#7BF0B5] font-semibold">
                {formatShortDate(settings.draw_at, true)}
              </span>
            </div>
            {countdown ? (
              <div className="glass-dark rounded-2xl p-2.5 grid grid-cols-4 gap-1 text-center text-white">
                <div>
                  <div className="text-lg font-bold tabular-nums leading-none">{countdown.d}</div>
                  <div className="text-xs text-white/70 mt-1">дней</div>
                </div>
                <div>
                  <div className="text-lg font-bold tabular-nums leading-none">{countdown.h}</div>
                  <div className="text-xs text-white/70 mt-1">часов</div>
                </div>
                <div>
                  <div className="text-lg font-bold tabular-nums leading-none">{countdown.m}</div>
                  <div className="text-xs text-white/70 mt-1">мин</div>
                </div>
                <div>
                  <div className="text-lg font-bold tabular-nums leading-none text-[#7BF0B5]">
                    {countdown.s}
                  </div>
                  <div className="text-xs text-white/70 mt-1">сек</div>
                </div>
              </div>
            ) : (
              <div className="glass-dark rounded-2xl px-3.5 py-2.5 text-xs text-white/90 text-center">
                Дата жеребьёвки скоро будет объявлена организатором 🎄
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Season Timeline */}
      <div className="tma-card rounded-2xl p-3.5">
        <div className="grid grid-cols-4 gap-1 text-center relative">
          <div
            className="absolute top-2.5 left-[12%] right-[12%] h-0.5"
            style={{ backgroundColor: 'var(--tma-border-strong)' }}
          />
          <div
            className="absolute top-2.5 left-[12%] w-[26%] h-0.5"
            style={{ backgroundColor: 'var(--tma-green)' }}
          />
          {[
            { st: 'done', t: 'Анкета', d: 'Готово' },
            { st: 'now', t: 'Жеребьёвка', d: formatShortDate(settings.draw_at, false) },
            {
              st: 'next',
              t: 'Отправка',
              d: settings.send_deadline ? `до ${formatDateOnly(settings.send_deadline)}` : 'скоро',
            },
            { st: 'next', t: 'Рождество', d: formatShortDate(settings.reveal_at, false) },
          ].map((item) => (
            <div key={item.t} className="relative z-10 flex flex-col items-center">
              <div
                className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold mb-1.5"
                style={
                  item.st === 'done'
                    ? { backgroundColor: 'var(--tma-green)', color: '#fff' }
                    : item.st === 'now'
                      ? {
                          backgroundColor: 'var(--tma-primary)',
                          color: '#fff',
                          boxShadow: '0 0 0 4px var(--tma-primary-soft)',
                        }
                      : {
                          backgroundColor: 'var(--tma-surface-2)',
                          border: '1.5px solid var(--tma-border-strong)',
                          color: 'var(--tma-text-muted)',
                        }
                }
              >
                {item.st === 'done' ? '✓' : ''}
              </div>
              <div className="text-xs font-semibold leading-tight">{item.t}</div>
              <div className="text-xs mt-0.5 truncate max-w-full" style={{ color: 'var(--tma-text-muted)' }}>
                {item.d}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Wishlist Carousel */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <div className="text-sm font-bold">
            Мой вишлист{' '}
            <span className="font-normal" style={{ color: 'var(--tma-text-muted)' }}>
              ({wishlist.length})
            </span>
          </div>
          <button
            onClick={onAddWishlist}
            className="text-xs font-semibold px-2.5 py-1 rounded-full"
            style={{ backgroundColor: 'var(--tma-green-soft)', color: 'var(--tma-green)' }}
          >
            + Добавить
          </button>
        </div>

        <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
          {wishlist.map((item) => (
            <button
              key={item.id}
              onClick={onOpenWishlist}
              className="tma-card shrink-0 w-44 rounded-2xl p-3 text-left space-y-1.5 active:scale-[0.98] transition-transform"
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className="text-xs font-semibold px-2 py-0.5 rounded-md truncate"
                  style={{ backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-green)' }}
                >
                  {item.store || 'Ссылка'}
                </span>
                {item.price ? (
                  <span className="text-xs font-semibold shrink-0" style={{ color: 'var(--tma-primary)' }}>
                    {item.price}
                  </span>
                ) : null}
              </div>
              <div className="text-xs font-semibold line-clamp-2 leading-snug">{item.title}</div>
            </button>
          ))}
          <button
            onClick={onAddWishlist}
            className="shrink-0 w-32 rounded-2xl p-3 border border-dashed flex flex-col items-center justify-center gap-1 text-xs font-medium min-h-[82px]"
            style={{ borderColor: 'var(--tma-border-strong)', color: 'var(--tma-text-muted)' }}
          >
            <span className="text-lg leading-none">+</span>
            <span>Новая идея</span>
          </button>
        </div>
      </div>

      {/* Participants + Budget Row */}
      <div className="grid grid-cols-[1fr_auto] gap-2.5">
        <button
          onClick={() => setRosterOpen(true)}
          className="tma-card rounded-2xl p-3.5 flex items-center justify-between gap-2 text-left active:scale-[0.99] transition-transform"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold">Участники чата</div>
            <div className="flex items-center -space-x-1.5 mt-1.5">
              {participants.slice(0, 5).map((p) => (
                <Avatar
                  key={p.id}
                  id={p.id}
                  name={p.full_name}
                  size="xs"
                  className="border-2 border-[var(--tma-surface)]"
                />
              ))}
              <span className="pl-3 text-xs font-medium" style={{ color: 'var(--tma-text-muted)' }}>
                {participants.length} чел.
              </span>
            </div>
          </div>
          <ChevronRight size={16} style={{ color: 'var(--tma-text-muted)' }} />
        </button>

        <div className="tma-card rounded-2xl p-3.5 flex flex-col justify-center">
          <div className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
            Бюджет
          </div>
          <div className="text-xs font-bold mt-1 whitespace-nowrap" style={{ color: 'var(--tma-green)' }}>
            {settings.budget_min}–{settings.budget_max} ₽
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex items-center justify-center gap-4 pt-1 text-xs">
        <button onClick={onEditProfile} className="font-medium" style={{ color: 'var(--tma-green)' }}>
          Редактировать анкету
        </button>
        <span style={{ color: 'var(--tma-border-strong)' }}>•</span>
        <button onClick={() => setLeaveConfirm(true)} style={{ color: 'var(--tma-text-muted)' }}>
          Выйти из игры
        </button>
      </div>

      {/* Roster Sheet */}
      <ModalSheet open={rosterOpen} onClose={() => setRosterOpen(false)}>
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">Участники ({participants.length})</h3>
            <button
              onClick={() => setRosterOpen(false)}
              className="text-xs font-medium"
              style={{ color: 'var(--tma-green)' }}
            >
              Готово
            </button>
          </div>
          <div className="tma-grouped-list">
            {participants.map((p) => (
              <div key={p.id} className="tma-grouped-row px-3.5 py-2.5 flex items-center gap-3">
                <Avatar id={p.id} name={p.full_name} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate">
                    {p.full_name}{' '}
                    {p.is_me ? <span style={{ color: 'var(--tma-green)' }}>(ты)</span> : null}
                  </div>
                  {p.instrument ? (
                    <div className="text-xs truncate" style={{ color: 'var(--tma-text-muted)' }}>
                      {p.instrument}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      </ModalSheet>

      {/* Leave Game Confirm Sheet */}
      <ModalSheet open={leaveConfirm} onClose={() => setLeaveConfirm(false)}>
        <div className="space-y-3.5">
          <h3 className="text-base font-bold">Выйти из игры?</h3>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--tma-text-muted)' }}>
            Ты перестанешь участвовать в жеребьёвке. До старта жеребьёвки можно вернуться в любой момент.
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setLeaveConfirm(false)}
              className="tma-btn-secondary flex-1 py-3 rounded-2xl text-xs font-semibold"
            >
              Остаться
            </button>
            <button
              onClick={() => {
                setLeaveConfirm(false);
                onLeaveGame();
              }}
              className="tma-btn-primary flex-1 py-3 rounded-2xl text-xs font-semibold"
            >
              Выйти
            </button>
          </div>
        </div>
      </ModalSheet>
    </div>
  );
}
