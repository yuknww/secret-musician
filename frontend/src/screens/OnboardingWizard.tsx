import { useState } from 'react';
import { ArrowRight, MapPin, Music, Star } from 'lucide-react';
import type { User } from '../types';
import { api } from '../api/client';
import { haptic } from '../telegram/webapp';

const ALL_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '—'];

export function OnboardingWizard({
  initialUser,
  onDone,
  onBackToWelcome,
  onToast,
}: {
  initialUser: User;
  onDone: () => Promise<void>;
  onBackToWelcome: () => void;
  onToast: (msg: string) => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState(
    initialUser.full_name || initialUser.tg_first_name || '',
  );
  const [phone, setPhone] = useState(initialUser.phone || '');
  const [instrument, setInstrument] = useState(initialUser.instrument || '');
  const [clothingSize, setClothingSize] = useState(initialUser.clothing_size || '—');
  const [homeAddress, setHomeAddress] = useState(initialUser.home_address || '');
  const [pvzAddresses, setPvzAddresses] = useState(initialUser.pvz_addresses || '');
  const [wishes, setWishes] = useState(initialUser.wishes || '');
  const [antiWishes, setAntiWishes] = useState(initialUser.anti_wishes || '');

  const meta = {
    1: {
      label: 'О тебе',
      title: 'Познакомимся',
      sub: 'Чтобы даритель знал, для кого готовит сюрприз',
      icon: <Music size={20} />,
    },
    2: {
      label: 'Доставка',
      title: 'Куда отправить подарок',
      sub: 'По адресу даритель найдёт ближайший ПВЗ, а ниже можно указать конкретные пункты',
      icon: <MapPin size={20} />,
    },
    3: {
      label: 'Пожелания',
      title: 'Твои пожелания',
      sub: 'Помоги Тайному Музыканту угадать с подарком',
      icon: <Star size={20} />,
    },
  }[step];

  const handleNext = () => {
    if (step === 1) {
      if (!fullName.trim() || !phone.trim()) {
        haptic('error');
        onToast('Заполни имя, фамилию и номер телефона');
        return;
      }
      haptic('select');
      setStep(2);
    } else if (step === 2) {
      if (!homeAddress.trim()) {
        haptic('error');
        onToast('Укажи город и адрес проживания');
        return;
      }
      haptic('select');
      setStep(3);
    }
  };

  const handleSubmit = async () => {
    if (!wishes.trim()) {
      haptic('error');
      onToast('Напиши хотя бы пару слов о пожеланиях к подарку');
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
      onToast('Анкета сохранена! Добро пожаловать в игру 🎄');
      await onDone();
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-full p-4 pb-6 flex flex-col justify-between gap-4 animate-view">
      <div className="space-y-4">
        {/* 3-Segment Stepper */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span style={{ color: 'var(--tma-green)' }}>Шаг {step} из 3</span>
            <span style={{ color: 'var(--tma-text-muted)' }}>{meta.label}</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {([1, 2, 3] as const).map((n) => (
              <div
                key={n}
                className="h-1.5 rounded-full transition-all"
                style={{
                  backgroundColor: n <= step ? 'var(--tma-green)' : 'var(--tma-border-strong)',
                }}
              />
            ))}
          </div>
        </div>

        {/* Heading */}
        <div className="flex items-start gap-3 pt-1">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--tma-green-soft)', color: 'var(--tma-green)' }}
          >
            {meta.icon}
          </div>
          <div>
            <h2 className="text-lg font-bold leading-snug">{meta.title}</h2>
            <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--tma-text-muted)' }}>
              {meta.sub}
            </p>
          </div>
        </div>

        {/* Step Fields */}
        {step === 1 && (
          <div className="tma-card rounded-3xl p-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Имя и фамилия *</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="tma-input w-full rounded-2xl px-3.5 py-3 text-sm"
                placeholder="Например: Даниил Соколов"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Номер телефона *</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="tma-input w-full rounded-2xl px-3.5 py-3 text-sm"
                placeholder="+7 (999) 000-00-00"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Инструмент или роль в чате</label>
              <input
                type="text"
                value={instrument}
                onChange={(e) => setInstrument(e.target.value)}
                className="tma-input w-full rounded-2xl px-3.5 py-3 text-sm"
                placeholder="Например: гитара, вокал, клавиши, звук"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-2">
                Размер одежды{' '}
                <span className="font-normal" style={{ color: 'var(--tma-text-muted)' }}>
                  (опционально)
                </span>
              </label>
              <div className="grid grid-cols-7 gap-1">
                {ALL_SIZES.map((sz) => {
                  const sel = clothingSize === sz;
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => {
                        haptic('select');
                        setClothingSize(sz);
                      }}
                      className="py-2 rounded-xl text-xs font-semibold transition-all text-center"
                      style={
                        sel
                          ? { backgroundColor: 'var(--tma-primary)', color: '#fff' }
                          : { backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-text-muted)' }
                      }
                    >
                      {sz}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="tma-card rounded-3xl p-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">Город и адрес проживания *</label>
              <input
                type="text"
                value={homeAddress}
                onChange={(e) => setHomeAddress(e.target.value)}
                className="tma-input w-full rounded-2xl px-3.5 py-3 text-sm"
                placeholder="г. Москва, ул. Покровка, д. 24"
              />
              <p className="text-xs mt-1.5" style={{ color: 'var(--tma-text-muted)' }}>
                Нужен, чтобы подобрать ближайший к тебе пункт выдачи
              </p>
            </div>

            <div className="pt-1 border-t" style={{ borderColor: 'var(--tma-border)' }}>
              <label className="block text-xs font-semibold mb-1.5 pt-2">
                Адреса удобных ПВЗ{' '}
                <span className="font-normal" style={{ color: 'var(--tma-text-muted)' }}>
                  (по желанию)
                </span>
              </label>
              <textarea
                rows={4}
                value={pvzAddresses}
                onChange={(e) => setPvzAddresses(e.target.value)}
                className="tma-input w-full rounded-2xl px-3.5 py-3 text-sm leading-relaxed"
                placeholder={'Укажи удобные пункты WB, Ozon, Яндекс Маркета или СДЭК\nНапример: Ozon ул. Маросейка 15, WB Покровка 28'}
              />
            </div>
          </div>
        )}

        {step === 3 && (
          <>
            <div className="tma-card rounded-3xl p-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Пожелания к подарку *</label>
                <textarea
                  rows={4}
                  value={wishes}
                  onChange={(e) => setWishes(e.target.value)}
                  className="tma-input w-full rounded-2xl px-3.5 py-3 text-sm leading-relaxed"
                  placeholder="Что тебя порадует? Хобби, кофе/чай, музыкальные штуки, книги..."
                />
              </div>

              <div className="pt-1 border-t" style={{ borderColor: 'var(--tma-border)' }}>
                <label
                  className="block text-xs font-semibold mb-1.5 pt-2"
                  style={{ color: 'var(--tma-ruby)' }}
                >
                  Чего точно НЕ дарить / аллергии
                </label>
                <textarea
                  rows={3}
                  value={antiWishes}
                  onChange={(e) => setAntiWishes(e.target.value)}
                  className="tma-input w-full rounded-2xl px-3.5 py-3 text-sm leading-relaxed"
                  placeholder="Аллергии, нелюбимые запахи или то, что уже есть"
                />
              </div>
            </div>

            <div
              className="rounded-2xl px-3.5 py-2.5 text-xs flex items-center gap-2.5"
              style={{ backgroundColor: 'var(--tma-green-soft)', color: 'var(--tma-green)' }}
            >
              <Star size={16} className="shrink-0" />
              <span>Ссылки на товары в вишлист добавишь на следующем экране</span>
            </div>
          </>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="flex items-center gap-2.5 pt-2">
        <button
          type="button"
          onClick={() => {
            if (step === 1) onBackToWelcome();
            else setStep((step - 1) as 1 | 2);
          }}
          className="tma-btn-secondary px-4 py-3.5 rounded-2xl text-sm font-semibold shrink-0"
        >
          Назад
        </button>

        {step < 3 ? (
          <button
            type="button"
            onClick={handleNext}
            className="tma-btn-primary flex-1 py-3.5 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2"
          >
            <span>{step === 1 ? 'Далее: Доставка' : 'Далее: Пожелания'}</span>
            <ArrowRight size={16} strokeWidth={2.4} />
          </button>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className="tma-btn-primary flex-1 py-3.5 rounded-2xl text-sm font-semibold"
          >
            {saving ? 'Сохраняем...' : 'Присоединиться к игре 🎄'}
          </button>
        )}
      </div>
    </div>
  );
}
