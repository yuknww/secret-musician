import React from 'react';
import { Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { avatarColor, formatKB, initials } from '../utils/format';
import { mediaUrl } from '../api/client';
import { setVerticalSwipesEnabled } from '../telegram/webapp';

let scrollLockCount = 0;
let savedBodyOverflow = '';

function acquireOverlayLock() {
  if (scrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setVerticalSwipesEnabled(false);
  }
  scrollLockCount += 1;
}

function releaseOverlayLock() {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount === 0) {
    document.body.style.overflow = savedBodyOverflow;
    setVerticalSwipesEnabled(true);
  }
}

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
    acquireOverlayLock();
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    return () => {
      releaseOverlayLock();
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

export function ImageLightbox({
  src,
  alt = 'Изображение',
  caption,
  onClose,
}: {
  src: string | null;
  alt?: string;
  caption?: string;
  onClose: () => void;
}) {
  const [scale, setScale] = React.useState(1);
  const scrollerRef = React.useRef<HTMLDivElement | null>(null);
  const pinchRef = React.useRef<{ dist: number; startScale: number } | null>(null);
  const lastTapRef = React.useRef<number>(0);

  React.useEffect(() => {
    if (!src) return;
    setScale(1);
    acquireOverlayLock();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      releaseOverlayLock();
    };
  }, [src, onClose]);

  if (!src) return null;

  const applyScale = (nextRaw: number) => {
    const next = Math.min(3.5, Math.max(1, Math.round(nextRaw * 100) / 100));
    const el = scrollerRef.current;
    if (el && next !== scale) {
      const ratio = next / scale;
      const centerX = (el.scrollLeft + el.clientWidth / 2) * ratio - el.clientWidth / 2;
      const centerY = (el.scrollTop + el.clientHeight / 2) * ratio - el.clientHeight / 2;
      setScale(next);
      requestAnimationFrame(() => {
        el.scrollLeft = Math.max(0, centerX);
        el.scrollTop = Math.max(0, centerY);
      });
    } else {
      setScale(next);
    }
  };

  const handleTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      applyScale(scale > 1.1 ? 1 : 2);
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
    }
  };

  const touchDist = (touches: React.TouchList) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/95 flex flex-col overscroll-none select-none"
      role="dialog"
      aria-modal="true"
    >
      {/* Top Floating Controls */}
      <div
        className="flex items-center justify-between gap-2 px-3 pb-2.5 shrink-0 border-b border-white/10"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={scale <= 1}
            onClick={() => applyScale(scale - 0.5)}
            className="w-9 h-9 rounded-full bg-white/15 text-white flex items-center justify-center disabled:opacity-35 active:scale-95 transition-transform"
            aria-label="Уменьшить"
          >
            <ZoomOut size={17} />
          </button>
          <button
            type="button"
            onClick={() => applyScale(scale > 1.1 ? 1 : 2)}
            className="px-2.5 h-9 rounded-full bg-white/15 text-white text-xs font-semibold tabular-nums"
          >
            {Math.round(scale * 100)}%
          </button>
          <button
            type="button"
            disabled={scale >= 3.5}
            onClick={() => applyScale(scale + 0.5)}
            className="w-9 h-9 rounded-full bg-white/15 text-white flex items-center justify-center disabled:opacity-35 active:scale-95 transition-transform"
            aria-label="Увеличить"
          >
            <ZoomIn size={17} />
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="h-9 px-3.5 rounded-full bg-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 active:scale-95 transition-transform"
        >
          <X size={15} />
          <span>Закрыть</span>
        </button>
      </div>

      {/* Full-Width Scrollable & Zoomable Canvas */}
      <div
        ref={scrollerRef}
        className="flex-1 min-h-0 overflow-auto overscroll-contain"
        style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x pan-y' }}
        onClick={(e) => {
          if (e.target === e.currentTarget && scale === 1) onClose();
        }}
        onTouchStart={(e) => {
          if (e.touches.length === 2) {
            pinchRef.current = { dist: touchDist(e.touches), startScale: scale };
          }
        }}
        onTouchMove={(e) => {
          if (e.touches.length === 2 && pinchRef.current) {
            const next = pinchRef.current.startScale * (touchDist(e.touches) / pinchRef.current.dist);
            setScale(Math.min(3.5, Math.max(1, Math.round(next * 100) / 100)));
          }
        }}
        onTouchEnd={(e) => {
          if (e.touches.length < 2) {
            pinchRef.current = null;
          }
        }}
      >
        <div className="min-h-full min-w-full flex">
          <div
            className="m-auto shrink-0"
            style={{
              width: `${scale * 100}%`,
              maxWidth: scale === 1 ? '540px' : 'none',
            }}
            onClick={handleTap}
          >
            <img
              src={src}
              alt={alt}
              draggable={false}
              className="w-full h-auto block bg-white"
            />
          </div>
        </div>
      </div>

      {/* Bottom Info / Hint Bar */}
      <div
        className="px-4 pt-2 text-center text-xs text-white/75 border-t border-white/10 shrink-0"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        {caption ? (
          <div className="font-mono font-bold text-sm text-white tracking-wider">{caption}</div>
        ) : (
          <span>Двойной тап или «+» для приближения</span>
        )}
      </div>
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
  const [fullscreenOpen, setFullscreenOpen] = React.useState(false);

  React.useEffect(() => {
    if (!open) setFullscreenOpen(false);
  }, [open]);

  return (
    <>
      <ModalSheet open={open} onClose={onClose}>
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">Получение подарка{service ? ` (${service})` : ''}</h3>
            <button onClick={onClose} className="text-xs font-medium" style={{ color: 'var(--tma-green)' }}>
              Закрыть
            </button>
          </div>

          {photoKey ? (
            <button
              type="button"
              onClick={() => setFullscreenOpen(true)}
              className="relative block w-full rounded-2xl overflow-hidden border bg-white active:opacity-95 text-left"
              style={{ borderColor: 'var(--tma-border)' }}
            >
              <img
                src={mediaUrl(photoKey)}
                alt="Штрихкод ПВЗ"
                className="w-full max-h-[52dvh] object-contain bg-white"
              />
              <span className="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-full bg-black/75 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm shadow-md">
                <Maximize2 size={13} />
                <span>На весь экран</span>
              </span>
            </button>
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
              Формат AVIF · {formatKB(photoSize)} · нажми на фото, чтобы увеличить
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

      <ImageLightbox
        src={fullscreenOpen && photoKey ? mediaUrl(photoKey) : null}
        alt="Штрихкод ПВЗ"
        caption={code ? `Код: ${code}` : undefined}
        onClose={() => setFullscreenOpen(false)}
      />
    </>
  );
}
