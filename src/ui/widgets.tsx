import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function formatMoney(value: number): string {
  return Math.round(value).toLocaleString('es-419');
}

export function percent(value: number, max: number): number {
  return Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
}

export function Badge({ children, tone = '' }: { children: ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function ActionButton({ children, onClick, icon: Icon, tone = '', disabled = false, title }: {
  children: ReactNode; onClick: () => void; icon?: LucideIcon; tone?: string; disabled?: boolean; title?: string;
}) {
  return <button type="button" className={`action-button ${tone}`} onClick={onClick} disabled={disabled} title={title}>
    {Icon && <Icon size={15} strokeWidth={1.8} />}<span>{children}</span>
  </button>;
}
