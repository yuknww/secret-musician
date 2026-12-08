export function initials(name: string): string {
  const parts = (name || '?').trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase();
}

export function avatarColor(id: number): string {
  const palette = ['#D92D3A', '#1F9D63', '#2E7D9B', '#E04F5F', '#2BB073', '#3D6A7E'];
  return palette[Math.abs(id) % palette.length];
}

export function formatShortDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return 'не задано';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const opts: Intl.DateTimeFormatOptions = withTime
    ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short' };
  return new Intl.DateTimeFormat('ru-RU', opts).format(d);
}

export function formatDateOnly(ymd: string | null | undefined): string {
  if (!ymd) return 'не задано';
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3) return ymd;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(d);
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatKB(bytes: number): string {
  if (!bytes) return '';
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

export function toLocalDateTimeInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
