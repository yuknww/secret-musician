import { useEffect, useRef } from 'react';
import { getInitData } from '../telegram/webapp';
import type {
  AdminOverview,
  AdminPairRow,
  AdminUserDetail,
  AdminUserSummary,
  BootstrapResponse,
  ChatChannel,
  ChatMessage,
  Exclusion,
  GameSettings,
  User,
  WishlistItem,
} from '../types';

const DEV_USER_KEY = 'sm_dev_tg_id';

export function getDevTelegramId(): string {
  return localStorage.getItem(DEV_USER_KEY) || '100001';
}

export function setDevTelegramId(id: string) {
  localStorage.setItem(DEV_USER_KEY, id);
}

function buildAuthHeaders(): Record<string, string> {
  const initData = getInitData();
  if (initData) {
    return { Authorization: `tma ${initData}` };
  }
  return { 'X-Dev-Telegram-Id': getDevTelegramId() };
}

export function mediaUrl(key: string): string {
  if (!key) return '';
  const initData = getInitData();
  if (initData) {
    return `/api/media/${encodeURIComponent(key)}?initData=${encodeURIComponent(initData)}`;
  }
  return `/api/media/${encodeURIComponent(key)}?devUserId=${encodeURIComponent(getDevTelegramId())}`;
}

async function request<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...buildAuthHeaders(),
    ...(opts.headers as Record<string, string> | undefined),
  };
  if (!(opts.body instanceof FormData) && opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, { ...opts, headers });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error(data?.error || `Ошибка запроса (${res.status})`);
  }
  return data as T;
}

export const api = {
  bootstrap: () => request<BootstrapResponse>('/api/bootstrap'),

  saveProfile: (payload: {
    full_name: string;
    phone: string;
    instrument: string;
    clothing_size: string;
    home_address: string;
    pvz_addresses: string;
    wishes: string;
    anti_wishes: string;
  }) => request<User>('/api/me/profile', { method: 'PUT', body: JSON.stringify(payload) }),

  leaveGame: () => request<{ ok: boolean }>('/api/me/leave', { method: 'DELETE' }),

  addWishlist: (payload: { title: string; url: string; store: string; price: string; note: string }) =>
    request<WishlistItem>('/api/me/wishlist', { method: 'POST', body: JSON.stringify(payload) }),

  deleteWishlist: (id: number) => request<{ ok: boolean }>(`/api/me/wishlist/${id}`, { method: 'DELETE' }),

  updateDelivery: (payload: {
    service: string;
    code: string;
    comment: string;
    photo_key: string;
    photo_size: number;
    reveal_message?: string;
  }) => request('/api/me/outgoing/delivery', { method: 'PUT', body: JSON.stringify(payload) }),

  updateRevealMessage: (reveal_message: string) =>
    request<{ ok: boolean }>('/api/me/outgoing/reveal-message', {
      method: 'PUT',
      body: JSON.stringify({ reveal_message }),
    }),

  markReceived: () => request<{ ok: boolean; gift_status: string }>('/api/me/incoming/received', { method: 'POST' }),

  listChatMessages: (channel: ChatChannel) =>
    request<{ my_role: 'giver' | 'recipient'; messages: ChatMessage[] }>(`/api/chats/${channel}/messages`),

  sendChatMessage: (channel: ChatChannel, payload: { text: string; photo_key?: string; photo_size_bytes?: number }) =>
    request<ChatMessage>(`/api/chats/${channel}/messages`, { method: 'POST', body: JSON.stringify(payload) }),

  uploadMedia: async (file: File): Promise<{ key: string; size_bytes: number; url: string; format: string }> => {
    const form = new FormData();
    form.append('file', file);
    return request('/api/media/upload', { method: 'POST', body: form });
  },

  // Admin
  adminOverview: () => request<AdminOverview>('/api/admin/overview'),
  adminUsers: () => request<AdminUserSummary[]>('/api/admin/users'),
  adminUserDetail: (id: number) => request<AdminUserDetail>(`/api/admin/users/${id}`),
  adminRemoveUser: (id: number) => request<{ ok: boolean }>(`/api/admin/users/${id}`, { method: 'DELETE' }),
  adminRemindUser: (id: number, message?: string) =>
    request<{ ok: boolean }>(`/api/admin/users/${id}/remind`, {
      method: 'POST',
      body: JSON.stringify({ message: message ?? '' }),
    }),
  adminPairs: () => request<AdminPairRow[]>('/api/admin/pairs'),
  adminExclusions: () => request<Exclusion[]>('/api/admin/exclusions'),
  adminAddExclusion: (payload: { user_a_id: number; user_b_id: number; reason: string }) =>
    request<Exclusion>('/api/admin/exclusions', { method: 'POST', body: JSON.stringify(payload) }),
  adminDeleteExclusion: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/exclusions/${id}`, { method: 'DELETE' }),
  adminUpdateSettings: (payload: {
    title: string;
    greeting: string;
    budget_min: string;
    budget_max: string;
    draw_at: string | null;
    auto_draw: boolean;
    send_deadline: string | null;
    reveal_at: string | null;
    reveal_mode: string;
  }) => request<GameSettings>('/api/admin/settings', { method: 'PUT', body: JSON.stringify(payload) }),
  adminReveal: () => request<{ ok: boolean }>('/api/admin/reveal', { method: 'POST' }),
  adminRunDraw: () => request<{ ok: boolean; pairs_count: number }>('/api/admin/draw', { method: 'POST' }),
  adminBroadcast: (audience: string, message: string) =>
    request<{ ok: boolean; count: number }>('/api/admin/broadcast', {
      method: 'POST',
      body: JSON.stringify({ audience, message }),
    }),
};

export interface WsEvent {
  type: 'connected' | 'chat_message' | 'gift_updated' | 'recipient_updated' | 'phase_changed';
  channel?: ChatChannel;
  payload?: unknown;
}

export function useGameWebSocket(enabled: boolean, onEvent: (evt: WsEvent) => void) {
  const cbRef = useRef(onEvent);
  cbRef.current = onEvent;

  useEffect(() => {
    if (!enabled) return;
    let closed = false;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const initData = getInitData();
      const qs = initData
        ? `initData=${encodeURIComponent(initData)}`
        : `devUserId=${encodeURIComponent(getDevTelegramId())}`;
      ws = new WebSocket(`${proto}//${window.location.host}/ws?${qs}`);

      ws.onopen = () => cbRef.current({ type: 'connected' });
      ws.onmessage = (e) => {
        try {
          const parsed = JSON.parse(e.data) as WsEvent;
          cbRef.current(parsed);
        } catch {
          // Ignore non-JSON frames
        }
      };

      ws.onclose = () => {
        if (!closed) {
          retryTimer = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      ws?.close();
    };
  }, [enabled]);
}
