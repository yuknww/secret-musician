import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Send, X } from 'lucide-react';
import type { ChatChannel, ChatMessage, OutgoingView } from '../types';
import { api, mediaUrl } from '../api/client';
import { ImageLightbox } from '../components/UI';
import { useLocalPhoto } from '../utils/useLocalPhoto';
import { haptic } from '../telegram/webapp';
import { formatKB, formatTime } from '../utils/format';

type Draft = {
  text: string;
  photoKey: string;
  photoSize: number;
  file: File | null;
  uploading: boolean;
  sending: boolean;
};

const emptyDraft: Draft = {
  text: '', photoKey: '', photoSize: 0, file: null, uploading: false, sending: false,
};

export function ChatsScreen({
  connectionVersion,
  channel,
  onChangeChannel,
  outgoing,
  unread,
  incomingEvent,
  onReadChannel,
  onToast,
}: {
  connectionVersion: number;
  channel: ChatChannel;
  onChangeChannel: (ch: ChatChannel) => void;
  outgoing: OutgoingView | null;
  unread: { recipient: number; santa: number };
  incomingEvent: { channel: ChatChannel; message: ChatMessage } | null;
  onReadChannel: (ch: ChatChannel) => void;
  onToast: (msg: string) => void;
}) {
  const [history, setHistory] = useState<Record<ChatChannel, ChatMessage[]>>({
    recipient: [], santa: [],
  });
  const messages = history[channel];
  const myRole = channel === 'recipient' ? 'giver' : 'recipient';
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<ChatChannel, Draft>>({
    recipient: emptyDraft, santa: emptyDraft,
  });
  const { text, photoKey, photoSize, file, uploading, sending } = drafts[channel];
  const preview = useLocalPhoto(file);
  const patchDraft = (patch: Partial<Draft>) => {
    setDrafts((prev) => ({ ...prev, [channel]: { ...prev[channel], ...patch } }));
  };
  const append = (message: ChatMessage) => {
    setHistory((prev) => {
      if (prev[channel].some((m) => m.id === message.id)) return prev;
      return { ...prev, [channel]: [...prev[channel], message] };
    });
  };
  const [zoomPhoto, setZoomPhoto] = useState<{ key: string; size: number } | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Load messages when switching channel
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .listChatMessages(channel)
      .then((res) => {
        if (cancelled) return;
        setHistory((prev) => {
          const loaded = res.messages || [];
          const latestId = loaded.at(-1)?.id ?? 0;
          return { ...prev, [channel]: [...loaded, ...prev[channel].filter((m) => m.id > latestId)] };
        });
        onReadChannel(channel);
      })
      .catch((e) => {
        if (!cancelled) {
          onToast(e instanceof Error ? e.message : 'Чат пока недоступен');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [channel, connectionVersion]);

  // Append incoming WebSocket chat message in real time
  useEffect(() => {
    if (!incomingEvent) return;
    if (incomingEvent.channel !== channel) return;
    append(incomingEvent.message);
    // Acknowledge read in background if message came from peer
    if (incomingEvent.message.sender_role !== myRole) {
      api.listChatMessages(channel).then(() => onReadChannel(channel)).catch(() => {});
    }
  }, [incomingEvent]);

  // Auto-scroll to bottom
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  const handleUpload = async (file: File) => {
    patchDraft({ uploading: true });
    try {
      const res = await api.uploadMedia(file);
      patchDraft({ photoKey: res.key, photoSize: res.size_bytes, file });
      haptic('select');
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Ошибка загрузки фото');
    } finally {
      patchDraft({ uploading: false });
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSend = async () => {
    const trimmed = text.trim();
    if (sending || uploading || (!trimmed && !photoKey)) return;
    patchDraft({ sending: true });
    try {
      const sent = await api.sendChatMessage(channel, {
        text: trimmed,
        photo_key: photoKey,
        photo_size_bytes: photoSize,
      });
      append(sent);
      patchDraft(emptyDraft);
      haptic('light');
    } catch (e) {
      haptic('error');
      onToast(e instanceof Error ? e.message : 'Не удалось отправить сообщение');
    } finally {
      patchDraft({ sending: false });
    }
  };

  return (
    <div className="w-full flex flex-col h-[calc(100dvh-110px-max(8px,env(safe-area-inset-bottom)))] animate-view">
      {/* Top Switcher & Context Banner */}
      <div className="px-4 pt-3 pb-2 space-y-2 shrink-0">
        <div
          className="grid grid-cols-2 p-1 rounded-2xl text-xs font-semibold"
          style={{ backgroundColor: 'var(--tma-surface-2)' }}
        >
          <button
            onClick={() => onChangeChannel('recipient')}
            className="py-2 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5"
            style={
              channel === 'recipient'
                ? {
                    backgroundColor: 'var(--tma-surface)',
                    color: 'var(--tma-text)',
                    boxShadow: 'var(--tma-shadow)',
                  }
                : { color: 'var(--tma-text-muted)' }
            }
          >
            <span>🎁 Кому дарю</span>
            {unread.recipient > 0 ? (
              <span
                className="min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center"
                style={{ backgroundColor: 'var(--tma-ruby)' }}
              >
                {unread.recipient}
              </span>
            ) : null}
          </button>

          <button
            onClick={() => onChangeChannel('santa')}
            className="py-2 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5"
            style={
              channel === 'santa'
                ? {
                    backgroundColor: 'var(--tma-surface)',
                    color: 'var(--tma-text)',
                    boxShadow: 'var(--tma-shadow)',
                  }
                : { color: 'var(--tma-text-muted)' }
            }
          >
            <span>🎭 Мой Музыкант</span>
            {unread.santa > 0 ? (
              <span
                className="min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center"
                style={{ backgroundColor: 'var(--tma-ruby)' }}
              >
                {unread.santa}
              </span>
            ) : null}
          </button>
        </div>

        <div
          className="rounded-2xl px-3.5 py-2 text-xs flex items-center justify-between gap-2"
          style={{ backgroundColor: 'var(--tma-surface)', border: '1px solid var(--tma-border)' }}
        >
          {channel === 'recipient' ? (
            <div className="min-w-0">
              <div className="font-semibold truncate">
                {outgoing ? outgoing.recipient.full_name : 'Твой получатель'}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--tma-text-muted)' }}>
                Ты пишешь анонимно — как «Тайный Музыкант»
              </div>
            </div>
          ) : (
            <div className="min-w-0">
              <div className="font-semibold">Твой Тайный Музыкант</div>
              <div className="text-[11px]" style={{ color: 'var(--tma-text-muted)' }}>
                Анонимный чат с тем, кто готовит подарок тебе
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-4 py-2 space-y-2.5">
        {loading ? (
          <div className="text-center py-10 text-xs" style={{ color: 'var(--tma-text-muted)' }}>
            Загружаем сообщения...
          </div>
        ) : messages.length === 0 ? (
          <div className="tma-card rounded-3xl p-6 text-center space-y-1.5 mt-4">
            <div className="text-2xl">{channel === 'recipient' ? '💌' : '🎭'}</div>
            <div className="text-sm font-semibold">Пока нет сообщений</div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--tma-text-muted)' }}>
              {channel === 'recipient'
                ? 'Можно уточнить цвет, размер, ближайший ПВЗ или отправить штрихкод — всё полностью анонимно!'
                : 'Можешь задать вопрос своему Тайному Музыканту или поблагодарить его за подсказки.'}
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.sender_role === myRole;
            return (
              <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 space-y-1.5 shadow-sm ${
                    isMine ? 'rounded-br-md' : 'rounded-bl-md'
                  }`}
                  style={
                    isMine
                      ? { backgroundColor: 'var(--tma-chat-out)', color: 'var(--tma-chat-out-fg)' }
                      : {
                          backgroundColor: 'var(--tma-chat-in)',
                          color: 'var(--tma-chat-in-fg)',
                          border: '1px solid var(--tma-border)',
                        }
                  }
                >
                  {m.photo_key ? (
                    <button
                      type="button"
                      onClick={() => setZoomPhoto({ key: m.photo_key, size: m.photo_size_bytes })}
                      className="block rounded-xl overflow-hidden bg-white"
                    >
                      <img
                        src={mediaUrl(m.photo_key)}
                        alt="Вложение"
                        className="max-h-56 w-auto object-contain"
                      />
                    </button>
                  ) : null}
                  {m.text ? (
                    <div className="text-sm leading-snug whitespace-pre-wrap break-words">
                      {m.text}
                    </div>
                  ) : null}
                  <div
                    className={`text-[10px] text-right ${isMine ? 'text-white/75' : ''}`}
                    style={!isMine ? { color: 'var(--tma-text-muted)' } : undefined}
                  >
                    {formatTime(m.created_at)}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div
        className="px-3 py-2 border-t space-y-2 shrink-0"
        style={{ backgroundColor: 'var(--tma-surface)', borderColor: 'var(--tma-border)' }}
      >
        {photoKey ? (
          <div
            className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl"
            style={{ backgroundColor: 'var(--tma-surface-2)' }}
          >
            <img
              src={preview}
              alt="Превью"
              className="w-10 h-10 rounded-lg object-cover bg-white"
            />
            <div className="text-xs flex-1 min-w-0">
              <div className="font-semibold">Фото готово</div>
              <div style={{ color: 'var(--tma-green)' }}>
                AVIF{photoSize ? ` · ${formatKB(photoSize)}` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                patchDraft({ photoKey: '', photoSize: 0, file: null });
              }}
              className="p-1"
              style={{ color: 'var(--tma-text-muted)' }}
            >
              <X size={15} />
            </button>
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUpload(file);
            }}
          />
          <button
            type="button"
            disabled={uploading || sending}
            onClick={() => fileRef.current?.click()}
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--tma-surface-2)', color: 'var(--tma-text-muted)' }}
            aria-label="Прикрепить фото"
          >
            <ImagePlus size={18} />
          </button>

          <input
            type="text"
            value={text}
            disabled={sending}
            onChange={(e) => patchDraft({ text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            className="tma-input flex-1 min-w-0 rounded-2xl px-3.5 py-2.5 text-sm"
            placeholder={uploading ? 'Сжимаем фото в AVIF...' : 'Анонимное сообщение...'}
          />

          <button
            type="button"
            disabled={sending || uploading || (!text.trim() && !photoKey)}
            onClick={handleSend}
            className="tma-btn-green w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            aria-label="Отправить"
          >
            <Send size={16} />
          </button>
        </div>
      </div>

      {/* Fullscreen Photo Preview */}
      <ImageLightbox
        src={zoomPhoto ? mediaUrl(zoomPhoto.key) : null}
        alt="Фото из чата"
        caption={zoomPhoto && zoomPhoto.size > 0 ? `AVIF · ${formatKB(zoomPhoto.size)}` : undefined}
        onClose={() => setZoomPhoto(null)}
      />
    </div>
  );
}
