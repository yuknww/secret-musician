import { useState } from 'react';
import { ExternalLink, Trash2 } from 'lucide-react';
import type { WishlistItem } from '../types';
import { api } from '../api/client';
import { ModalSheet } from '../components/UI';
import { haptic, openExternal } from '../telegram/webapp';

export function WishlistScreen({
  items,
  isPostDraw,
  addModalOpen,
  setAddModalOpen,
  onRefresh,
  onToast,
}: {
  items: WishlistItem[];
  isPostDraw: boolean;
  addModalOpen: boolean;
  setAddModalOpen: (v: boolean) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [store, setStore] = useState('');
  const [price, setPrice] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async () => {
    if (!title.trim() || !url.trim()) {
      haptic('error');
      onToast('Укажи название и ссылку на товар');
      return;
    }
    setSaving(true);
    try {
      await api.addWishlist({
        title: title.trim(),
        url: url.trim(),
        store: store.trim(),
        price: price.trim(),
        note: note.trim(),
      });
      haptic('success');
      setUrl('');
      setTitle('');
      setStore('');
      setPrice('');
      setNote('');
      setAddModalOpen(false);
      onToast(isPostDraw ? 'Добавлено! Даритель получил уведомление 🔔' : 'Добавлено в вишлист ⭐');
      await onRefresh();
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Ошибка добавления');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.deleteWishlist(id);
      haptic('select');
      onToast('Удалено из вишлиста');
      await onRefresh();
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Не удалось удалить');
    }
  };

  return (
    <div className="p-4 pb-24 space-y-4 animate-view">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Мой вишлист</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--tma-text-muted)' }}>
            {isPostDraw
              ? 'При обновлении твой Тайный Музыкант получит пуш в Telegram'
              : 'Добавь ссылки на товары — это поможет дарителю выбрать подарок'}
          </p>
        </div>
        <button
          onClick={() => setAddModalOpen(true)}
          className="tma-btn-primary px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0"
        >
          + Добавить
        </button>
      </div>

      <div className="space-y-2.5">
        {items.length === 0 ? (
          <div className="tma-card rounded-3xl p-8 text-center space-y-2">
            <div className="text-2xl">⭐</div>
            <div className="text-sm font-semibold">Вишлист пока пуст</div>
            <div className="text-xs" style={{ color: 'var(--tma-text-muted)' }}>
              Добавь ссылки на товары с WB, Ozon, Яндекс Маркета или любого сайта
            </div>
          </div>
        ) : (
          items.map((item) => (
            <div key={item.id} className="tma-card rounded-2xl p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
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
                </div>
                <button
                  onClick={() => handleDelete(item.id)}
                  className="p-1.5 rounded-lg hover:opacity-70 shrink-0"
                  style={{ color: 'var(--tma-text-muted)' }}
                  aria-label="Удалить"
                >
                  <Trash2 size={15} />
                </button>
              </div>
              {item.note ? (
                <p className="text-xs leading-relaxed" style={{ color: 'var(--tma-text-muted)' }}>
                  {item.note}
                </p>
              ) : null}
              <button
                onClick={() => openExternal(item.url)}
                className="text-xs font-semibold inline-flex items-center gap-1"
                style={{ color: 'var(--tma-green)' }}
              >
                <span>Перейти к товару</span>
                <ExternalLink size={12} />
              </button>
            </div>
          ))
        )}
      </div>

      {/* Add Wishlist Item Sheet */}
      <ModalSheet open={addModalOpen} onClose={() => setAddModalOpen(false)}>
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">Новая идея в вишлист</h3>
            <button
              onClick={() => setAddModalOpen(false)}
              className="text-xs"
              style={{ color: 'var(--tma-text-muted)' }}
            >
              Отмена
            </button>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Ссылка на товар *</label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
              placeholder="https://ozon.ru/t/... или wildberries.ru/..."
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Название *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
              placeholder="Например: Струны Elixir 11-52"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold mb-1">Магазин (авто)</label>
              <input
                type="text"
                value={store}
                onChange={(e) => setStore(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2.5 text-xs"
                placeholder="WB / Ozon / ЯМ"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Цена (примерно)</label>
              <input
                type="text"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2.5 text-xs"
                placeholder="~1 800 ₽"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Комментарий</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="tma-input w-full rounded-xl px-3 py-2.5 text-xs"
              placeholder="Цвет, размер или модель"
            />
          </div>
          <button
            disabled={saving}
            onClick={handleAdd}
            className="tma-btn-primary w-full py-3.5 rounded-2xl text-sm font-semibold"
          >
            {saving ? 'Добавляем...' : 'Добавить в вишлист ⭐'}
          </button>
        </div>
      </ModalSheet>
    </div>
  );
}
