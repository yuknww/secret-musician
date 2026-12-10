import React from 'react';
import { avatarColor, formatKB, initials } from '../utils/format';
import { mediaUrl } from '../api/client';
import { setVerticalSwipesEnabled } from '../telegram/webapp';

export function Avatar({
  id,
  name,
  size = 'md',
  className = '',
}: {
  id: number;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const sizes = {
    xs: 'w-6 h-6 text-xs rounded-full',
    sm: 'w-8 h-8 text-xs rounded-full',
    md: 'w-10 h-10 text-xs rounded-full',
    lg: 'w-12 h-12 text-sm rounded-2xl',
    xl: 'w-16 h-16 text-xl rounded-2xl',
  };
  return (
    <div
      className={`${sizes[size]} font-bold text-white flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ backgroundColor: avatarColor(id) }}
    >
      {initials(name)}
    </div>
  );
}

export interface DockTab {
  key: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
  active: boolean;
  onClick: () => void;
}

export function BottomDock({ tabs }: { tabs: DockTab[] }) {
  return (
    <nav
      className="fixed bottom-0 inset-x-0 z-30 border-t px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      style={{
        backgroundColor: 'var(--tma-dock)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderColor: 'var(--tma-border)',
      }}
    >
      <div
        className="max-w-md mx-auto grid gap-1"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      >
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={tab.onClick}
            className="flex flex-col items-center justify-center py-1 rounded-2xl transition-all relative"
            style={{ color: tab.active ? 'var(--tma-primary)' : 'var(--tma-text-muted)' }}
          >
            <div
              className="relative px-3 py-1 rounded-full transition-colors"
              style={{ backgroundColor: tab.active ? 'var(--tma-primary-soft)' : 'transparent' }}
            >
              {tab.icon}
              {tab.badge && tab.badge > 0 ? (
                <span
                  className="absolute -top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full font-bold flex items-center justify-center text-white"
                  style={{ backgroundColor: 'var(--tma-ruby)', fontSize: '10px' }}
                >
                  {tab.badge > 9 ? '9+' : tab.badge}
                </span>
              ) : null}
            </div>
            <span className={`text-xs mt-0.5 ${tab.active ? 'font-semibold' : 'font-normal'}`}>
              {tab.label}
            </span>
          </button>
        ))}
      </div>
    </nav>
  );
}

export function ModalSheet({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const scrollRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setVerticalSwipesEnabled(false);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      setVerticalSwipesEnabled(true);
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end justify-center overscroll-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-t-[26px] max-h-[88dvh] flex flex-col overflow-hidden"
        style={{
          backgroundColor: 'var(--tma-surface)',
          color: 'var(--tma-text)',
          borderTop: '1px solid var(--tma-border)',
        }}
      >
        <div
          className="w-10 h-1 rounded-full mx-auto mt-2.5 mb-1 shrink-0 opacity-25"
          style={{ backgroundColor: 'var(--tma-text)' }}
        />
        <div
          ref={scrollRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

export function ToggleSwitch({ checked, onChange }: { checked: boolean; onChange: (val: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="ios-switch"
      style={{ backgroundColor: checked ? 'var(--tma-green)' : 'var(--tma-border-strong)' }}
      aria-pressed={checked}
    >
      <span
        className="ios-switch-knob"
        style={{ transform: `translateX(${checked ? '18px' : '0px'})` }}
      />
    </button>
  );
}

export function ProgressRing({ value, total, color }: { value: number; total: number; color: string }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  const r = 24;
  const c = 2 * Math.PI * r;
  const offset = c - (pct / 100) * c;
  return (
    <svg width="62" height="62" viewBox="0 0 62 62" className="shrink-0">
      <circle cx="31" cy="31" r={r} fill="none" stroke="var(--tma-surface-2)" strokeWidth="6" />
      <circle
        cx="31"
        cy="31"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform="rotate(-90 31 31)"
        style={{ transition: 'stroke-dashoffset 0.4s ease' }}
      />
      <text x="31" y="35" textAnchor="middle" fill="var(--tma-text)" fontSize="13" fontWeight="700">
        {pct}%
      </text>
    </svg>
  );
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      className="fixed top-4 left-4 right-4 max-w-sm mx-auto z-[60] px-4 py-2.5 rounded-2xl text-xs font-medium shadow-xl text-center animate-pop"
      style={{
        backgroundColor: '#13221D',
        color: '#FFFFFF',
        border: '1px solid rgba(53,201,130,0.4)',
      }}
    >
      {message}
    </div>
  );
}

export function BarcodeViewerModal({
  open,
  onClose,
  service,
  code,
  comment,
  photoKey,
  photoSize,
  canMarkReceived,
  onMarkReceived,
  onCopy,
}: {
  open: boolean;
  onClose: () => void;
  service: string;
  code: string;
  comment: string;
  photoKey: string;
  photoSize: number;
  canMarkReceived: boolean;
  onMarkReceived: () => void;
  onCopy: (txt: string, label: string) => void;
}) {
  return (
    <ModalSheet open={open} onClose={onClose}>
      <div className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold">Получение подарка{service ? ` (${service})` : ''}</h3>
          <button onClick={onClose} className="text-xs font-medium" style={{ color: 'var(--tma-green)' }}>
            Закрыть
          </button>
        </div>

        {photoKey ? (
          <div className="rounded-2xl overflow-hidden border bg-white" style={{ borderColor: 'var(--tma-border)' }}>
            <img
              src={mediaUrl(photoKey)}
              alt="Штрихкод ПВЗ"
              className="w-full max-h-[52vh] object-contain bg-white"
            />
          </div>
        ) : null}

        {code ? (
          <div
            className="rounded-2xl p-3.5 flex items-center justify-between gap-2"
            style={{ backgroundColor: 'var(--tma-surface-2)' }}
          >
            <div>
              <div className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
                Код получения / трек
              </div>
              <div className="font-mono font-bold text-base tracking-wider mt-0.5">{code}</div>
            </div>
            <button
              onClick={() => onCopy(code, 'код получения')}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0"
              style={{ backgroundColor: 'var(--tma-green-soft)', color: 'var(--tma-green)' }}
            >
              Копировать
            </button>
          </div>
        ) : null}

        {comment ? (
          <div className="rounded-2xl p-3 text-xs space-y-1" style={{ backgroundColor: 'var(--tma-surface-2)' }}>
            <div className="font-semibold">Комментарий дарителя</div>
            <div style={{ color: 'var(--tma-text-muted)' }}>{comment}</div>
          </div>
        ) : null}

        {photoSize > 0 ? (
          <div className="text-xs px-1" style={{ color: 'var(--tma-text-muted)' }}>
            Формат AVIF · {formatKB(photoSize)}
          </div>
        ) : null}

        {canMarkReceived ? (
          <button
            onClick={() => {
              onClose();
              onMarkReceived();
            }}
            className="tma-btn-green w-full py-3.5 rounded-2xl text-sm font-semibold"
          >
            🎉 Я забрал(а) подарок!
          </button>
        ) : null}
      </div>
    </ModalSheet>
  );
}
