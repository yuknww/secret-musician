import { useState } from 'react';
import { Lock, Send, Sparkles } from 'lucide-react';
import type { GameSettings, OutgoingView, RevealedSanta } from '../types';
import { api } from '../api/client';
import { haptic, openTelegramUser } from '../telegram/webapp';
import { formatShortDate } from '../utils/format';

export function RevealScreen({
  settings,
  userId,
  canReveal,
  revealedSanta,
  outgoing,
  onRefresh,
  onToast,
}: {
  settings: GameSettings;
  userId: number;
  canReveal: boolean;
  revealedSanta: RevealedSanta | null;
  outgoing: OutgoingView | null;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const storageKey = `sm_envelope_opened_${userId}_${outgoing?.recipient.id ?? 'main'}`;
  const [opened, setOpened] = useState<boolean>(() => localStorage.getItem(storageKey) === '1');
  const [myMessage, setMyMessage] = useState(outgoing?.reveal_message || '');
  const [savingMsg, setSavingMsg] = useState(false);

  const handleOpenEnvelope = () => {
    haptic('success');
    localStorage.setItem(storageKey, '1');
    setOpened(true);
  };

  const handleSaveRevealMsg = async () => {
    setSavingMsg(true);
    try {
      await api.updateRevealMessage(myMessage.trim());
      haptic('success');
      onToast('Поздравление сохранено в конверт 🎄');
      await onRefresh();
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Не удалось сохранить поздравление');
    } finally {
      setSavingMsg(false);
    }
  };

  const lockHint = (() => {
    switch (settings.reveal_mode) {
      case 'date':
        return `Конверт откроется ${formatShortDate(settings.reveal_at, true)}`;
      case 'received':
        return 'Конверт откроется сразу после того, как ты отметишь «Подарок получен»';
      case 'manual':
        return 'Организатор откроет конверты для всех одновременно в день Рождества';
      default:
        return settings.reveal_at
          ? `Откроется ${formatShortDate(settings.reveal_at, true)} или сразу после получения подарка`
          : 'Откроется после получения подарка или по команде организатора';
    }
  })();

  const outgoingStatusLabel = (() => {
    if (!outgoing) return '';
    switch (outgoing.gift_status) {
      case 'preparing':
        return 'Готовится';
      case 'in_transit':
        return `В пути (${outgoing.delivery_service})`;
      case 'at_pvz':
        return `На ПВЗ (${outgoing.delivery_service})`;
      case 'received':
        return 'Получен 🎉';
    }
  })();

  return (
    <div className="p-4 pb-24 space-y-4 animate-view">
      {/* Main Reveal Card */}
      {!canReveal ? (
        <div className="tma-card rounded-3xl overflow-hidden">
          <div className="relative h-56 w-full">
            <img
              src="/assets/reveal.webp"
              alt="Запечатанный конверт"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D1A18]/80 via-transparent to-transparent" />
            <div className="absolute top-3 left-3">
              <span className="glass-pill px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5">
                <Lock size={12} />
                Секрет сохраняется
              </span>
            </div>
          </div>
          <div className="p-5 text-center space-y-2">
            <h2 className="text-lg font-bold">Кто твой Тайный Музыкант?</h2>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--tma-text-muted)' }}>
              {lockHint}
            </p>
          </div>
        </div>
      ) : !opened || !revealedSanta ? (
        <div className="tma-card rounded-3xl overflow-hidden animate-pop">
          <div className="relative h-60 w-full">
            <img
              src="/assets/reveal.webp"
              alt="Конверт готов к открытию"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D1A18]/80 via-transparent to-transparent" />
            <div className="absolute inset-x-4 bottom-4 text-white text-center">
              <div className="text-xs uppercase tracking-wider text-[#8EF2BF] font-bold">
                С Рождеством!
              </div>
              <h2 className="text-xl font-bold mt-0.5">Время снять маску!</h2>
            </div>
          </div>
          <div className="p-4 space-y-3 text-center">
            <p className="text-xs leading-relaxed" style={{ color: 'var(--tma-text-muted)' }}>
              Конверт с именем твоего Тайного Музыканта уже готов. Нажми, чтобы открыть!
            </p>
            <button
              onClick={handleOpenEnvelope}
              className="tma-btn-primary w-full py-3.5 rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <Sparkles size={16} />
              Открыть конверт 🎄
            </button>
          </div>
        </div>
      ) : (
        <div className="tma-card rounded-3xl overflow-hidden animate-pop">
          <div className="relative h-44 w-full">
            <img
              src="/assets/reveal.webp"
              alt="Твой Тайный Музыкант"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D1A18]/90 via-[#0D1A18]/30 to-transparent" />
            <div className="absolute inset-x-4 bottom-4 text-center text-white">
              <div className="text-xs text-[#8EF2BF] font-semibold">Твоим Тайным Музыкантом был</div>
              <h2 className="text-2xl font-bold mt-0.5">{revealedSanta.full_name}</h2>
              <div className="text-xs text-white/85 mt-0.5">
                {[
                  revealedSanta.instrument ? `🎵 ${revealedSanta.instrument}` : '',
                  revealedSanta.username ? `@${revealedSanta.username}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>
          </div>

          <div className="p-4 space-y-3.5">
            {revealedSanta.reveal_message ? (
              <div
                className="rounded-2xl p-3.5 space-y-1"
                style={{
                  backgroundColor: 'var(--tma-green-soft)',
                  border: '1px solid var(--tma-green-border)',
                }}
              >
                <div className="text-xs font-bold" style={{ color: 'var(--tma-green)' }}>
                  Поздравление из конверта 💌
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-line">
                  {revealedSanta.reveal_message}
                </p>
              </div>
            ) : null}

            {revealedSanta.username ? (
              <button
                onClick={() => openTelegramUser(revealedSanta.username)}
                className="tma-btn-green w-full py-3.5 rounded-2xl text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Send size={15} />
                Поблагодарить в Telegram
              </button>
            ) : null}
          </div>
        </div>
      )}

      {/* Outgoing Gift & Own Reveal Greeting Editor */}
      {outgoing ? (
        <div className="tma-card rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
                Твой подарок для
              </div>
              <div className="text-sm font-bold truncate">{outgoing.recipient.full_name}</div>
            </div>
            <span
              className="px-2.5 py-1 rounded-full text-xs font-semibold shrink-0"
              style={{
                backgroundColor:
                  outgoing.gift_status === 'preparing'
                    ? 'var(--tma-primary-soft)'
                    : 'var(--tma-green-soft)',
                color:
                  outgoing.gift_status === 'preparing'
                    ? 'var(--tma-primary)'
                    : 'var(--tma-green)',
              }}
            >
              {outgoingStatusLabel}
            </span>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold">
              Твоё поздравление в конверте (увидит при раскрытии)
            </label>
            <textarea
              rows={3}
              value={myMessage}
              onChange={(e) => setMyMessage(e.target.value)}
              className="tma-input w-full rounded-xl px-3 py-2 text-xs"
              placeholder="Напиши пару тёплых слов к Рождеству..."
            />
            <button
              disabled={savingMsg}
              onClick={handleSaveRevealMsg}
              className="tma-btn-secondary w-full py-2.5 rounded-xl text-xs font-semibold"
            >
              {savingMsg ? 'Сохраняем...' : 'Сохранить поздравление'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
