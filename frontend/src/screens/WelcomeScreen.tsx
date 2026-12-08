import { ArrowRight, Gift, Lock, Music, Shuffle } from 'lucide-react';
import type { GameSettings } from '../types';
import { formatDateOnly, formatShortDate } from '../utils/format';

export function WelcomeScreen({
  settings,
  canRegister,
  onStart,
}: {
  settings: GameSettings;
  canRegister: boolean;
  onStart: () => void;
}) {
  const drawLabel = settings.draw_at ? formatShortDate(settings.draw_at, false) : 'скоро';
  const deadlineLabel = settings.send_deadline ? formatDateOnly(settings.send_deadline) : 'Рождества';

  return (
    <div className="min-h-full flex flex-col justify-between animate-view pb-6">
      <div>
        {/* Framed Cartoon Santa Hero with Rounded Corners (No overlapping top pill) */}
        <div className="px-4 pt-3">
          <div
            className="relative w-full overflow-hidden rounded-[26px] shadow-sm"
            style={{ height: '220px', border: '1px solid var(--tma-border)' }}
          >
            <img
              src="/assets/hero.webp"
              alt="Тайный Музыкант"
              className="w-full h-full object-cover object-center"
            />
            <div
              className="absolute inset-x-0 bottom-0 h-16 pointer-events-none"
              style={{ background: 'var(--tma-hero-fade)' }}
            />
          </div>
        </div>

        {/* Centered Brand Identity */}
        <div className="px-5 -mt-5 relative z-10 text-center space-y-1.5">
          <div
            className="inline-flex items-center justify-center w-11 h-11 rounded-2xl shadow-md mb-0.5 text-white"
            style={{ background: 'linear-gradient(135deg, #D92D3A, #EE424F)' }}
          >
            <Music size={21} strokeWidth={2.2} />
          </div>
          <h1 className="text-2xl font-bold tracking-tight leading-tight">{settings.title}</h1>
          <p className="text-xs leading-relaxed max-w-[300px] mx-auto" style={{ color: 'var(--tma-text-muted)' }}>
            {settings.greeting}
          </p>
        </div>

        {/* Concise Rules Card (including approximate budget) */}
        <div className="px-4 mt-4">
          <div className="tma-card rounded-3xl p-4 space-y-3">
            <div className="flex items-start gap-3">
              <div
                className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                style={{ backgroundColor: 'var(--tma-green-soft)', color: 'var(--tma-green)' }}
              >
                <Shuffle size={15} strokeWidth={2.2} />
              </div>
              <p className="text-xs leading-relaxed">
                <strong>Жеребьёвка {drawLabel}</strong> — все участники перемешиваются случайным образом, и бот
                пришлёт тебе имя того, кому ты даришь подарок.
              </p>
            </div>

            <div className="flex items-start gap-3">
              <div
                className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                style={{ backgroundColor: 'var(--tma-primary-soft)', color: 'var(--tma-primary)' }}
              >
                <Lock size={15} strokeWidth={2.2} />
              </div>
              <p className="text-xs leading-relaxed">
                <strong>Полная тайна</strong> — каждый знает только своего получателя и не знает, кто готовит
                подарок ему, до самого Рождества.
              </p>
            </div>

            <div className="flex items-start gap-3">
              <div
                className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                style={{ backgroundColor: 'var(--tma-green-soft)', color: 'var(--tma-green)' }}
              >
                <Gift size={15} strokeWidth={2.2} />
              </div>
              <p className="text-xs leading-relaxed">
                Примерный бюджет —{' '}
                <strong>
                  {settings.budget_min}–{settings.budget_max} ₽
                </strong>
                . Отправить подарок на удобный ПВЗ нужно до <strong>{deadlineLabel}</strong>.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Primary CTA */}
      <div className="p-4 pt-4">
        {canRegister ? (
          <button
            onClick={onStart}
            className="tma-btn-primary w-full py-3.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2"
          >
            <span>Присоединиться к игре</span>
            <ArrowRight size={16} strokeWidth={2.4} />
          </button>
        ) : (
          <div
            className="tma-card rounded-2xl p-3.5 text-center text-xs"
            style={{ color: 'var(--tma-text-muted)' }}
          >
            Регистрация в этом сезоне уже закрыта — жеребьёвка состоялась 🎄
          </div>
        )}
      </div>
    </div>
  );
}
