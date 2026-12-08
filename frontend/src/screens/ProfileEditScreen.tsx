import { useState } from 'react';
import type { User } from '../types';
import { api } from '../api/client';
import { haptic } from '../telegram/webapp';

const ALL_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '—'];

export function ProfileEditScreen({
  user,
  isPostDraw,
  onSaved,
  onToast,
}: {
  user: User;
  isPostDraw: boolean;
  onSaved: () => Promise<void>;
  onToast: (msg: string) => void;
}) {
  const [tab, setTab] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone);
  const [instrument, setInstrument] = useState(user.instrument);
  const [clothingSize, setClothingSize] = useState(user.clothing_size || '—');
  const [homeAddress, setHomeAddress] = useState(user.home_address);
  const [pvzAddresses, setPvzAddresses] = useState(user.pvz_addresses);
  const [wishes, setWishes] = useState(user.wishes);
  const [antiWishes, setAntiWishes] = useState(user.anti_wishes);

  const handleSave = async () => {
    if (!fullName.trim() || !phone.trim() || !homeAddress.trim() || !wishes.trim()) {
      haptic('error');
      onToast('Заполни обязательные поля: имя, телефон, адрес и пожелания');
      return;
    }
    setSaving(true);
    try {
      await api.saveProfile({
        full_name: fullName.trim(),
        phone: phone.trim(),
        instrument: instrument.trim(),
        clothing_size: clothingSize,
        home_address: homeAddress.trim(),
        pvz_addresses: pvzAddresses.trim(),
        wishes: wishes.trim(),
        anti_wishes: antiWishes.trim(),
      });
      haptic('success');
      onToast(
        isPostDraw
          ? 'Анкета обновлена! Твой Тайный Музыкант получил пуш в ТГ 🔔'
          : 'Анкета сохранена ✓',
      );
      await onSaved();
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 pb-24 space-y-4 animate-view">
      <div>
        <h2 className="text-lg font-bold">Моя анкета</h2>
        <p className="text-xs mt-0.5" style={{ color: 'var(--tma-text-muted)' }}>
          {isPostDraw
            ? 'При сохранении твой Тайный Музыкант получит уведомление в Telegram'
            : 'Эту информацию увидит только твой Тайный Музыкант и организатор'}
        </p>
      </div>

      <div
        className="grid grid-cols-3 p-1 rounded-2xl text-xs font-semibold"
        style={{ backgroundColor: 'var(--tma-surface-2)' }}
      >
        {(
          [
            [1, 'О тебе'],
            [2, 'Доставка'],
            [3, 'Пожелания'],
          ] as const
        ).map(([n, l]) => (
          <button
            key={n}
            type="button"
            onClick={() => setTab(n)}
            className="py-2 rounded-xl transition-all"
            style={
              tab === n
                ? {
                    backgroundColor: 'var(--tma-surface)',
                    color: 'var(--tma-text)',
                    boxShadow: 'var(--tma-shadow)',
                  }
                : { color: 'var(--tma-text-muted)' }
            }
          >
            {l}
          </button>
        ))}
      </div>

      <div className="tma-card rounded-3xl p-4 space-y-3.5">
        {tab === 1 && (
          <>
            <div>
              <label className="block text-xs font-semibold mb-1">Имя и фамилия *</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Номер телефона *</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Инструмент или роль в чате</label>
              <input
                type="text"
                value={instrument}
                onChange={(e) => setInstrument(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">Размер одежды</label>
              <div className="grid grid-cols-7 gap-1">
                {ALL_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setClothingSize(sz)}
                    className="py-2 rounded-xl text-xs font-semibold"
                    style={
                      clothingSize === sz
                        ? { backgroundColor: 'var(--tma-primary)', color: '#fff' }
                        : { backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-text-muted)' }
                    }
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === 2 && (
          <>
            <div>
              <label className="block text-xs font-semibold mb-1">Город и адрес проживания *</label>
              <input
                type="text"
                value={homeAddress}
                onChange={(e) => setHomeAddress(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Адреса удобных ПВЗ (по желанию)</label>
              <textarea
                rows={4}
                value={pvzAddresses}
                onChange={(e) => setPvzAddresses(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
                placeholder="Например: Ozon ул. Маросейка 15, WB Покровка 28"
              />
            </div>
          </>
        )}

        {tab === 3 && (
          <>
            <div>
              <label className="block text-xs font-semibold mb-1">Пожелания к подарку *</label>
              <textarea
                rows={4}
                value={wishes}
                onChange={(e) => setWishes(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--tma-ruby)' }}>
                Чего точно НЕ дарить / аллергии
              </label>
              <textarea
                rows={3}
                value={antiWishes}
                onChange={(e) => setAntiWishes(e.target.value)}
                className="tma-input w-full rounded-xl px-3 py-2.5 text-sm"
              />
            </div>
          </>
        )}
      </div>

      <button
        disabled={saving}
        onClick={handleSave}
        className="tma-btn-primary w-full py-3.5 rounded-2xl text-sm font-semibold"
      >
        {saving ? 'Сохраняем...' : 'Сохранить изменения'}
      </button>
    </div>
  );
}
