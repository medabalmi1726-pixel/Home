import type { AvatarColor } from '../types';
import { getInitials } from '../utils/householdLogic';

const COLOR_MAP: Record<AvatarColor, string> = {
  spruce: 'bg-emerald-900 text-white',
  slate: 'bg-slate-700 text-white',
  indigo: 'bg-indigo-800 text-white',
  amber: 'bg-amber-700 text-white',
  teal: 'bg-teal-800 text-white',
  rose: 'bg-rose-800 text-white',
};

interface AvatarBadgeProps {
  name: string;
  color?: AvatarColor;
  size?: 'sm' | 'md' | 'lg';
}

export function AvatarBadge({ name, color = 'spruce', size = 'md' }: AvatarBadgeProps) {
  const sizeClass =
    size === 'sm'
      ? 'w-7 h-7 text-xs'
      : size === 'lg'
        ? 'w-10 h-10 text-sm'
        : 'w-8 h-8 text-xs';

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-lg font-display font-semibold shrink-0 select-none ${sizeClass} ${COLOR_MAP[color] || COLOR_MAP.spruce}`}
    >
      {getInitials(name)}
    </span>
  );
}
