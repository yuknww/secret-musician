import { useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gift,
  ImagePlus,
  MessageCircle,
  Package,
  QrCode,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import type { GameSettings, IncomingView, OutgoingView } from '../types';
import { api, mediaUrl } from '../api/client';
import { Avatar, BarcodeViewerModal, ModalSheet } from '../components/UI';
import { useLocalPhoto } from '../utils/useLocalPhoto';
import { haptic, openExternal } from '../telegram/webapp';
import { formatDateOnly, formatKB } from '../utils/format';

const SERVICES = ['Ozon', 'Wildberries', 'Яндекс Маркет', 'СДЭК', 'Почта России', 'Лично / другое'];

export function ActiveHomeScreen({
  settings,
  outgoing,
  incoming,
  canReveal,
  onOpenChat,
  onOpenReveal,
  onRefresh,
  onToast,
}: {
  settings: GameSettings;
  outgoing: OutgoingView | null;
  incoming: IncomingView | null;
  canReveal: boolean;
  onOpenChat: (channel: 'recipient' | 'santa') => void;
  onOpenReveal: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [subTab, setSubTab] = useState<'profile' | 'wishlist'>('profile');
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [incomingViewerOpen, setIncomingViewerOpen] = useState(false);
  const [outgoingViewerOpen, setOutgoingViewerOpen] = useState(false);
  const [markingReceived, setMarkingReceived] = useState(false);

  // Dispatch modal form state
  const [service, setService] = useState(outgoing?.delivery_service || 'Ozon');
  const [customService, setCustomService] = useState('');
  const [code, setCode] = useState(outgoing?.delivery_code || '');
  const [comment, setComment] = useState(outgoing?.delivery_comment || '');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const preview = useLocalPhoto(photoFile);
  const [photoKey, setPhotoKey] = useState(outgoing?.delivery_photo_key || '');
  const [photoSize, setPhotoSize] = useState(outgoing?.delivery_photo_size || 0);
  const [revealMessage, setRevealMessage] = useState(outgoing?.reveal_message || '');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const openDispatchModal = () => {
    const existingSvc = outgoing?.delivery_service || 'Ozon';
    if (SERVICES.includes(existingSvc)) {
      setService(existingSvc);
      setCustomService('');
    } else {
      setService('Лично / другое');
      setCustomService(existingSvc);
    }
    setCode(outgoing?.delivery_code || '');
    setComment(outgoing?.delivery_comment || '');
    setPhotoFile(null);
    setPhotoKey(outgoing?.delivery_photo_key || '');
    setPhotoSize(outgoing?.delivery_photo_size || 0);
    setRevealMessage(outgoing?.reveal_message || '');
    setDispatchOpen(true);
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      haptic('select');
      onToast(`Скопирован ${label}`);
    } catch {
      onToast('Не удалось скопировать');
    }
  };

  const handleUploadBarcode = async (file: File) => {
    setUploading(true);
    try {
      const res = await api.uploadMedia(file);
      setPhotoFile(file);
      setPhotoKey(res.key);
      setPhotoSize(res.size_bytes);
      haptic('success');
      onToast(`Скриншот сжат в AVIF (${formatKB(res.size_bytes)}) ✓`);
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Ошибка загрузки изображения');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSaveDelivery = async () => {
    const finalService =
      service === 'Лично / другое' && customService.trim() ? customService.trim() : service;
    if (!finalService.trim()) {
      haptic('error');
      onToast('Выбери службу доставки');
      return;
    }
    const isInitialDispatch = outgoing?.gift_status === 'preparing';
    const nextCode = isInitialDispatch ? '' : code.trim();
    const nextPhotoKey = isInitialDispatch ? '' : photoKey;
    const nextPhotoSize = isInitialDispatch ? 0 : photoSize;

    setSaving(true);
    try {
      await api.updateDelivery({
        service: finalService,
        code: nextCode,
        comment: comment.trim(),
        photo_key: nextPhotoKey,
        photo_size: nextPhotoSize,
        reveal_message: revealMessage.trim(),
      });
      haptic('success');
      const hasPickup = Boolean(nextCode || nextPhotoKey);
      onToast(
        hasPickup
          ? 'Данные для получения сохранены 📲'
          : 'Отмечено: подарок в пути! Код ПВЗ добавишь, когда посылка приедет 🚚',
      );
      setDispatchOpen(false);
      await onRefresh();
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Не удалось сохранить доставку');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkReceived = async () => {
    setMarkingReceived(true);
    try {
      await api.markReceived();
      haptic('success');
      onToast('Ура! Отметили, что подарок получен 🎉');
      await onRefresh();
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Не удалось отметить получение');
    } finally {
      setMarkingReceived(false);
    }
  };

  if (!outgoing) {
    return (
      <div className="p-4 pb-24 animate-view">
        <div className="tma-card rounded-3xl p-6 text-center space-y-2">
          <div className="text-3xl">🎄</div>
          <div className="text-base font-bold">Жеребьёвка уже прошла</div>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--tma-text-muted)' }}>
            Ты не успел(а) зарегистрироваться до жеребьёвки в этом сезоне. Если это ошибка — напиши организатору!
          </p>
        </div>
      </div>
    );
  }

  const r = outgoing.recipient;
  const hasPickup = Boolean(outgoing.delivery_code || outgoing.delivery_photo_key);

  const statusPill = (() => {
    switch (outgoing.gift_status) {
      case 'in_transit':
        return {
          text: `🚚 В пути · ${outgoing.delivery_service}`,
          bg: 'rgba(31, 157, 99, 0.88)',
        };
      case 'at_pvz':
        return {
          text: `✓ На ПВЗ · ${outgoing.delivery_service}`,
          bg: 'rgba(31, 157, 99, 0.94)',
        };
      case 'received':
        return {
          text: '🎉 Подарок получен',
          bg: 'rgba(27, 147, 92, 0.95)',
        };
      default:
        return {
          text: settings.send_deadline
            ? `Отправить до ${formatDateOnly(settings.send_deadline)}`
            : 'Готовим подарок',
          bg: 'rgba(217, 45, 58, 0.90)',
        };
    }
  })();

  return (
    <div className="p-4 pb-24 space-y-4 animate-view">
      {/* Incoming Gift Status Banner */}
      {incoming ? (
        <div
          className="rounded-3xl p-3.5 space-y-2.5"
          style={
            incoming.gift_status === 'at_pvz' || incoming.gift_status === 'received'
              ? {
                  backgroundColor: 'var(--tma-green-soft)',
                  border: '1px solid var(--tma-green-border)',
                }
              : {
                  backgroundColor: 'var(--tma-surface)',
                  border: '1px solid var(--tma-border)',
                  boxShadow: 'var(--tma-shadow)',
                }
          }
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor:
                    incoming.gift_status === 'preparing'
                      ? 'var(--tma-primary-soft)'
                      : 'var(--tma-green-soft)',
                  color:
                    incoming.gift_status === 'preparing'
                      ? 'var(--tma-primary)'
                      : 'var(--tma-green)',
                }}
              >
                {incoming.gift_status === 'preparing' && <Gift size={18} />}
                {incoming.gift_status === 'in_transit' && <Truck size={18} />}
                {incoming.gift_status === 'at_pvz' && <QrCode size={18} />}
                {incoming.gift_status === 'received' && <CheckCircle2 size={18} />}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold leading-snug">
                  {incoming.gift_status === 'preparing' && 'Твой Тайный Музыкант выбирает подарок'}
                  {incoming.gift_status === 'in_transit' &&
                    `Подарок для тебя в пути (${incoming.delivery_service})`}
                  {incoming.gift_status === 'at_pvz' &&
                    `Подарок ждёт на ПВЗ (${incoming.delivery_service})!`}
                  {incoming.gift_status === 'received' && 'Ты получил(а) свой подарок! 🎉'}
                </div>
                <div className="text-xs mt-0.5 leading-snug" style={{ color: 'var(--tma-text-muted)' }}>
                  {incoming.gift_status === 'preparing' &&
                    'Если даритель захочет что-то уточнить, он напишет в анонимный чат'}
                  {incoming.gift_status === 'in_transit' &&
                    (incoming.delivery_comment ||
                      'Как только заказ приедет на ПВЗ, здесь появятся код и штрихкод')}
                  {incoming.gift_status === 'at_pvz' &&
                    (incoming.delivery_code
                      ? `Код: ${incoming.delivery_code}${incoming.delivery_photo_key ? ' · есть штрихкод' : ''}`
                      : 'Даритель прикрепил штрихкод для получения')}
                  {incoming.gift_status === 'received' &&
                    (canReveal
                      ? 'Конверт уже можно открыть и узнать имя дарителя!'
                      : 'Скоро откроем конверты и узнаем, кто был твоим Тайным Музыкантом')}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {incoming.gift_status === 'preparing' && (
              <button
                onClick={() => onOpenChat('santa')}
                className="tma-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <MessageCircle size={13} />
                Написать Музыканту
              </button>
            )}

            {incoming.gift_status === 'in_transit' && (
              <>
                <button
                  onClick={() => onOpenChat('santa')}
                  className="tma-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <MessageCircle size={13} />
                  Чат с дарителем
                </button>
                <button
                  disabled={markingReceived}
                  onClick={handleMarkReceived}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold"
                  style={{ backgroundColor: 'var(--tma-green-soft)', color: 'var(--tma-green)' }}
                >
                  {markingReceived ? 'Сохраняем...' : 'Я уже забрал(а)'}
                </button>
              </>
            )}

            {incoming.gift_status === 'at_pvz' && (
              <>
                <button
                  onClick={() => setIncomingViewerOpen(true)}
                  className="tma-btn-green flex-1 py-2 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <QrCode size={14} />
                  Код и штрихкод
                </button>
                <button
                  disabled={markingReceived}
                  onClick={handleMarkReceived}
                  className="tma-btn-secondary flex-1 py-2 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <Check size={14} />
                  {markingReceived ? '...' : 'Подарок получен'}
                </button>
              </>
            )}

            {incoming.gift_status === 'received' && canReveal && (
              <button
                onClick={onOpenReveal}
                className="tma-btn-primary w-full py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Sparkles size={14} />
                Узнать своего Тайного Музыканта 🎄
              </button>
            )}
          </div>
        </div>
      ) : null}

      {/* Recipient Showcase Card */}
      <div
        className="tma-card rounded-3xl overflow-hidden"
        style={{ border: '1px solid var(--tma-border)' }}
      >
        <div className="relative h-40 w-full">
          <img
            src="/assets/parcel.webp"
            alt="Твой получатель"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D1A18]/90 via-[#0D1A18]/25 to-transparent" />
          <div className="absolute top-3 right-3">
            <span
              className="px-2.5 py-1 rounded-full text-xs font-semibold text-white shadow-sm"
              style={{ backgroundColor: statusPill.bg }}
            >
              {statusPill.text}
            </span>
          </div>
          <div className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-2 text-white">
            <div className="min-w-0">
              <div className="text-xs text-white/80 font-medium">Ты даришь подарок</div>
              <h2 className="text-xl font-bold leading-tight truncate mt-0.5">{r.full_name}</h2>
              {r.instrument ? (
                <div className="text-xs text-[#8EF2BF] font-medium truncate mt-0.5">
                  🎵 {r.instrument}
                </div>
              ) : null}
            </div>
            <Avatar id={r.id} name={r.full_name} size="md" className="border-2 border-white/60" />
          </div>
        </div>

        <div className="p-3.5 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => onOpenChat('recipient')}
              className="tma-btn-secondary py-2.5 px-3 rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <MessageCircle size={15} />
              Тайный чат
            </button>

            {outgoing.gift_status === 'preparing' ? (
              <button
                onClick={openDispatchModal}
                className="tma-btn-primary py-2.5 px-3 rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Package size={15} />
                Отправил подарок
              </button>
            ) : outgoing.gift_status === 'in_transit' ? (
              <button
                onClick={openDispatchModal}
                className="tma-btn-green py-2.5 px-3 rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <QrCode size={15} />
                Добавить код / QR
              </button>
            ) : (
              <button
                onClick={openDispatchModal}
                className="tma-btn-secondary py-2.5 px-3 rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                style={{ color: 'var(--tma-green)' }}
              >
                <Check size={15} />
                Данные доставки
              </button>
            )}
          </div>

          {/* 2-Step Post-Dispatch Status Helper */}
          {outgoing.gift_status === 'in_transit' ? (
            <div
              className="rounded-2xl p-3 flex items-center justify-between gap-2.5"
              style={{
                backgroundColor: 'var(--tma-primary-soft)',
                border: '1px solid var(--tma-ruby-border)',
              }}
            >
              <div className="text-xs leading-snug min-w-0">
                <span className="font-semibold">Подарок в пути ({outgoing.delivery_service}).</span>{' '}
                <span style={{ color: 'var(--tma-text-muted)' }}>
                  Как приедет на ПВЗ — добавь код или штрихкод, получатель сразу получит пуш.
                </span>
              </div>
              <button
                onClick={openDispatchModal}
                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold shrink-0 text-white"
                style={{ backgroundColor: 'var(--tma-primary)' }}
              >
                + Код
              </button>
            </div>
          ) : null}

          {(outgoing.gift_status === 'at_pvz' || outgoing.gift_status === 'received') && hasPickup ? (
            <div
              className="rounded-2xl p-3 flex items-center justify-between gap-2"
              style={{ backgroundColor: 'var(--tma-surface-2)' }}
            >
              <div className="min-w-0 text-xs">
                <div className="font-semibold truncate">
                  {outgoing.delivery_service}
                  {outgoing.delivery_code ? ` · ${outgoing.delivery_code}` : ''}
                </div>
                <div style={{ color: 'var(--tma-text-muted)' }}>
                  {outgoing.delivery_photo_key
                    ? `Штрихкод AVIF (${formatKB(outgoing.delivery_photo_size)})`
                    : 'Код передан получателю'}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {outgoing.delivery_photo_key ? (
                  <button
                    onClick={() => setOutgoingViewerOpen(true)}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-semibold"
                    style={{ backgroundColor: 'var(--tma-green-soft)', color: 'var(--tma-green)' }}
                  >
                    Фото
                  </button>
                ) : null}
                <button
                  onClick={openDispatchModal}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-semibold"
                  style={{ color: 'var(--tma-text-muted)' }}
                >
                  Изм.
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Segmented Control: Profile & Delivery | Wishlist */}
      <div
        className="grid grid-cols-2 p-1 rounded-2xl text-xs font-semibold"
        style={{ backgroundColor: 'var(--tma-surface-2)' }}
      >
        <button
          onClick={() => setSubTab('profile')}
          className="py-2 rounded-xl transition-all"
          style={
            subTab === 'profile'
              ? {
                  backgroundColor: 'var(--tma-surface)',
                  color: 'var(--tma-text)',
                  boxShadow: 'var(--tma-shadow)',
                }
              : { color: 'var(--tma-text-muted)' }
          }
        >
          Анкета и доставка
        </button>
        <button
          onClick={() => setSubTab('wishlist')}
          className="py-2 rounded-xl transition-all"
          style={
            subTab === 'wishlist'
              ? {
                  backgroundColor: 'var(--tma-surface)',
                  color: 'var(--tma-text)',
                  boxShadow: 'var(--tma-shadow)',
                }
              : { color: 'var(--tma-text-muted)' }
          }
        >
          Вишлист ({outgoing.wishlist.length})
        </button>
      </div>

      {subTab === 'profile' ? (
        <div className="space-y-3">
          <div className="tma-grouped-list">
            {/* Phone */}
            <div className="tma-grouped-row px-4 py-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
                  Номер телефона
                </div>
                <div className="text-sm font-semibold mt-0.5">{r.phone}</div>
              </div>
              <button
                onClick={() => handleCopy(r.phone, 'номер телефона')}
                className="p-2 rounded-xl shrink-0"
                style={{ backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-green)' }}
                aria-label="Копировать телефон"
              >
                <Copy size={15} />
              </button>
            </div>

            {/* Home address */}
            <div className="tma-grouped-row px-4 py-3 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
                  Адрес проживания
                </div>
                <div className="text-sm font-medium mt-0.5 leading-snug">{r.home_address}</div>
              </div>
              <button
                onClick={() => handleCopy(r.home_address, 'адрес')}
                className="p-2 rounded-xl shrink-0"
                style={{ backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-green)' }}
                aria-label="Копировать адрес"
              >
                <Copy size={15} />
              </button>
            </div>

            {/* PVZ addresses */}
            {r.pvz_addresses ? (
              <div className="tma-grouped-row px-4 py-3 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
                    Удобные пункты выдачи (ПВЗ)
                  </div>
                  <div className="text-sm font-medium mt-0.5 whitespace-pre-line leading-snug">
                    {r.pvz_addresses}
                  </div>
                </div>
                <button
                  onClick={() => handleCopy(r.pvz_addresses, 'адрес ПВЗ')}
                  className="p-2 rounded-xl shrink-0"
                  style={{ backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-green)' }}
                  aria-label="Копировать ПВЗ"
                >
                  <Copy size={15} />
                </button>
              </div>
            ) : null}

            {/* Clothing size */}
            {r.clothing_size && r.clothing_size !== '—' ? (
              <div className="tma-grouped-row px-4 py-3 flex items-center justify-between">
                <span className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
                  Размер одежды
                </span>
                <span
                  className="px-2.5 py-0.5 rounded-lg text-xs font-bold"
                  style={{ backgroundColor: 'var(--tma-green-soft)', color: 'var(--tma-green)' }}
                >
                  {r.clothing_size}
                </span>
              </div>
            ) : null}

            {/* Wishes */}
            <div className="tma-grouped-row px-4 py-3 space-y-1">
              <div className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
                Пожелания к подарку
              </div>
              <div className="text-sm leading-relaxed whitespace-pre-line">{r.wishes}</div>
            </div>
          </div>

          {r.anti_wishes ? (
            <div
              className="rounded-2xl p-3.5 space-y-1"
              style={{
                backgroundColor: 'var(--tma-ruby-soft)',
                border: '1px solid var(--tma-ruby-border)',
              }}
            >
              <div className="text-xs font-bold" style={{ color: 'var(--tma-ruby)' }}>
                Чего точно НЕ дарить / аллергии
              </div>
              <div className="text-xs leading-relaxed whitespace-pre-line">{r.anti_wishes}</div>
            </div>
          ) : null}

          <div className="text-center text-xs px-2" style={{ color: 'var(--tma-text-muted)' }}>
            Ориентир бюджета: {settings.budget_min}–{settings.budget_max} ₽
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {outgoing.wishlist.length === 0 ? (
            <div className="tma-card rounded-3xl p-6 text-center space-y-1.5">
              <div className="text-2xl">🎁</div>
              <div className="text-sm font-semibold">Вишлист пока пуст</div>
              <p className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
                Ориентируйся на пожелания в анкете или спроси в анонимном чате!
              </p>
            </div>
          ) : (
            outgoing.wishlist.map((item) => (
              <div key={item.id} className="tma-card rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <span
                    className="text-xs font-semibold px-2 py-0.5 rounded-md"
                    style={{ backgroundColor: 'var(--tma-green-soft)', color: 'var(--tma-green)' }}
                  >
                    {item.store || 'Ссылка'}
                  </span>
                  {item.price ? (
                    <span className="text-xs font-semibold" style={{ color: 'var(--tma-primary)' }}>
                      {item.price}
                    </span>
                  ) : null}
                </div>
                <div className="text-sm font-semibold leading-snug">{item.title}</div>
                {item.note ? (
                  <div className="text-xs leading-relaxed" style={{ color: 'var(--tma-text-muted)' }}>
                    {item.note}
                  </div>
                ) : null}
                <button
                  onClick={() => openExternal(item.url)}
                  className="text-xs font-semibold inline-flex items-center gap-1"
                  style={{ color: 'var(--tma-green)' }}
                >
                  Открыть товар
                  <ExternalLink size={12} />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* 2-Step Gift Dispatch Modal */}
      <ModalSheet open={dispatchOpen} onClose={() => setDispatchOpen(false)}>
        {outgoing.gift_status === 'preparing' ? (
          /* STEP 1: Mark gift sent (in_transit) — compact form without QR/code */
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Отправка подарка</h3>
              <button
                onClick={() => setDispatchOpen(false)}
                className="text-xs"
                style={{ color: 'var(--tma-text-muted)' }}
              >
                Отмена
              </button>
            </div>

            {/* Required: Service */}
            <div>
              <label className="block text-xs font-semibold mb-1.5">Служба доставки *</label>
              <div className="grid grid-cols-3 gap-1.5">
                {SERVICES.map((svc) => (
                  <button
                    key={svc}
                    type="button"
                    onClick={() => setService(svc)}
                    className="py-2 px-2 rounded-xl text-xs font-semibold truncate transition-colors"
                    style={
                      service === svc
                        ? { backgroundColor: 'var(--tma-primary)', color: '#fff' }
                        : { backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-text-muted)' }
                    }
                  >
                    {svc}
                  </button>
                ))}
              </div>
              {service === 'Лично / другое' ? (
                <input
                  type="text"
                  value={customService}
                  onChange={(e) => setCustomService(e.target.value)}
                  className="tma-input w-full rounded-xl px-3 py-2 text-xs mt-2"
                  placeholder="Уточни способ доставки (необязательно)"
                />
              ) : null}
            </div>

            {/* Optional: Comment */}
            <div>
              <label className="block text-xs font-semibold mb-1">
                Комментарий (адрес ПВЗ, когда ждать)
              </label>
              <input
                type="text"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
                placeholder="Например: приедет 20 дек на Ozon Маросейка"
              />
            </div>

            {/* Optional: Christmas Reveal Message */}
            <div>
              <label className="block text-xs font-semibold mb-1">
                Поздравление к Рождеству (открытка при раскрытии)
              </label>
              <textarea
                rows={2}
                value={revealMessage}
                onChange={(e) => setRevealMessage(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2 text-xs"
                placeholder="Тёплое пожелание, которое откроется в конверте 🎄"
              />
            </div>

            <div
              className="rounded-2xl px-3 py-2.5 text-xs leading-snug"
              style={{
                backgroundColor: 'var(--tma-green-soft)',
                border: '1px solid var(--tma-green-border)',
                color: 'var(--tma-text-muted)',
              }}
            >
              Код получения и QR/штрихкод добавишь позже — когда посылка приедет на ПВЗ.
            </div>

            <button
              disabled={saving}
              onClick={handleSaveDelivery}
              className="tma-btn-primary w-full py-3.5 rounded-2xl text-sm font-semibold"
            >
              {saving ? 'Сохраняем...' : 'Отметить: подарок в пути 🚚'}
            </button>
          </div>
        ) : (
          /* STEP 2: Gift already sent — add/edit pickup code & QR/barcode screenshot */
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {outgoing.gift_status === 'in_transit'
                  ? 'Данные для получения'
                  : 'Данные доставки и ПВЗ'}
              </h3>
              <button
                onClick={() => setDispatchOpen(false)}
                className="text-xs"
                style={{ color: 'var(--tma-text-muted)' }}
              >
                Отмена
              </button>
            </div>

            {/* Pickup code */}
            <div>
              <label className="block text-xs font-semibold mb-1">
                Код получения / трек-номер
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2.5 text-sm font-mono"
                placeholder="Например: 482-910"
              />
            </div>

            {/* Barcode / QR screenshot -> AVIF */}
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                Скриншот QR-кода / штрихкода ПВЗ
              </label>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadBarcode(file);
                }}
              />
              {photoKey ? (
                <div
                  className="rounded-2xl p-2.5 flex items-center gap-3"
                  style={{
                    backgroundColor: 'var(--tma-surface-2)',
                    border: '1px solid var(--tma-border)',
                  }}
                >
                  <img
                    src={photoFile ? preview : mediaUrl(photoKey)}
                    alt="Штрихкод"
                    className="w-14 h-14 rounded-xl object-cover bg-white shrink-0"
                  />
                  <div className="min-w-0 flex-1 text-xs">
                    <div className="font-semibold">Скриншот загружен</div>
                    <div style={{ color: 'var(--tma-green)' }}>
                      AVIF{photoSize ? ` · ${formatKB(photoSize)}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoFile(null);
                      setPhotoKey('');
                      setPhotoSize(0);
                    }}
                    className="p-1.5 rounded-lg"
                    style={{ color: 'var(--tma-text-muted)' }}
                    aria-label="Удалить скриншот"
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                  className="w-full py-3 rounded-2xl border border-dashed text-xs font-semibold flex items-center justify-center gap-2"
                  style={{
                    borderColor: 'var(--tma-border-strong)',
                    color: 'var(--tma-text-muted)',
                  }}
                >
                  <ImagePlus size={16} />
                  {uploading ? 'Сжимаем в AVIF...' : 'Прикрепить фото / QR-код'}
                </button>
              )}
            </div>

            {/* Comment */}
            <div>
              <label className="block text-xs font-semibold mb-1">
                Комментарий (адрес ПВЗ, срок хранения)
              </label>
              <input
                type="text"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
                placeholder="Например: лежит до 25 дек на Ozon Маросейка"
              />
            </div>

            {/* Service & Greeting */}
            <div className="pt-2 border-t space-y-3" style={{ borderColor: 'var(--tma-border)' }}>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Служба доставки *</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {SERVICES.map((svc) => (
                    <button
                      key={svc}
                      type="button"
                      onClick={() => setService(svc)}
                      className="py-2 px-2 rounded-xl text-xs font-semibold truncate transition-colors"
                      style={
                        service === svc
                          ? { backgroundColor: 'var(--tma-primary)', color: '#fff' }
                          : { backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-text-muted)' }
                      }
                    >
                      {svc}
                    </button>
                  ))}
                </div>
                {service === 'Лично / другое' ? (
                  <input
                    type="text"
                    value={customService}
                    onChange={(e) => setCustomService(e.target.value)}
                    className="tma-input w-full rounded-xl px-3 py-2 text-xs mt-2"
                    placeholder="Уточни способ доставки (необязательно)"
                  />
                ) : null}
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Поздравление к Рождеству (открытка при раскрытии)
                </label>
                <textarea
                  rows={2}
                  value={revealMessage}
                  onChange={(e) => setRevealMessage(e.target.value)}
                  className="tma-input w-full rounded-xl px-3 py-2 text-xs"
                  placeholder="Тёплое пожелание, которое откроется в конверте 🎄"
                />
              </div>
            </div>

            <button
              disabled={saving || uploading}
              onClick={handleSaveDelivery}
              className={`w-full py-3.5 rounded-2xl text-sm font-semibold ${
                code.trim() || photoKey ? 'tma-btn-green' : 'tma-btn-primary'
              }`}
            >
              {saving
                ? 'Сохраняем...'
                : code.trim() || photoKey
                  ? 'Отправить данные получателю 📲'
                  : 'Сохранить изменения'}
            </button>
          </div>
        )}
      </ModalSheet>

      {/* Incoming Barcode Viewer Modal */}
      {incoming ? (
        <BarcodeViewerModal
          open={incomingViewerOpen}
          onClose={() => setIncomingViewerOpen(false)}
          service={incoming.delivery_service}
          code={incoming.delivery_code}
          comment={incoming.delivery_comment}
          photoKey={incoming.delivery_photo_key}
          photoSize={incoming.delivery_photo_size}
          canMarkReceived={incoming.gift_status !== 'received'}
          onMarkReceived={handleMarkReceived}
          onCopy={handleCopy}
        />
      ) : null}

      {/* Outgoing Barcode Viewer Modal */}
      <BarcodeViewerModal
        open={outgoingViewerOpen}
        onClose={() => setOutgoingViewerOpen(false)}
        service={outgoing.delivery_service}
        code={outgoing.delivery_code}
        comment={outgoing.delivery_comment}
        photoKey={outgoing.delivery_photo_key}
        photoSize={outgoing.delivery_photo_size}
        canMarkReceived={false}
        onMarkReceived={() => {}}
        onCopy={handleCopy}
      />
    </div>
  );
}
