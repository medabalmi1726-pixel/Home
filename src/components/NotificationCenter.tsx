import { Bell, CheckCheck, X } from 'lucide-react';
import type { ChoreNotification } from '../types';
import { formatRelativeTime, isNotificationRelevantToUser } from '../utils/householdLogic';

interface NotificationCenterProps {
  open: boolean;
  onClose: () => void;
  currentUid: string;
  notifications: ChoreNotification[];
  permission: NotificationPermission | 'unsupported';
  onMarkRead: (notif: ChoreNotification) => void;
  onMarkAllRead: () => void;
  onEnableAlerts: () => void;
}

export function NotificationCenter({
  open,
  onClose,
  currentUid,
  notifications,
  permission,
  onMarkRead,
  onMarkAllRead,
  onEnableAlerts,
}: NotificationCenterProps) {
  if (!open) return null;

  const relevant = notifications.filter(
    (n) => isNotificationRelevantToUser(n, currentUid) || n.actorUid === currentUid
  );

  return (
    <div
      role="dialog"
      aria-label="Chore notifications"
      className="fixed right-4 top-16 lg:top-[72px] z-40 w-[calc(100vw-2rem)] max-w-sm bg-white border border-slate-200/95 rounded-xl shadow-[0_14px_34px_-10px_rgba(15,23,42,0.16)] overflow-hidden animate-hearth-modal"
    >
      <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-emerald-900" aria-hidden="true" />
          <h2 className="font-display text-sm font-semibold text-slate-900">Chore Alerts</h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 rounded cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Read all
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chore alerts panel"
            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {permission !== 'granted' && (
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            Turn on browser &amp; FCM alerts for instant chore updates.
          </p>
          <button
            type="button"
            onClick={onEnableAlerts}
            className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            Enable
          </button>
        </div>
      )}

      <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
        {relevant.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-slate-500">
            No chore alerts yet. Assignments and completions appear here in real time.
          </p>
        ) : (
          relevant.map((item) => {
            const isUnread =
              isNotificationRelevantToUser(item, currentUid) &&
              !item.readBy.includes(currentUid);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onMarkRead(item)}
                className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                  isUnread ? 'bg-emerald-50/40' : 'bg-white'
                }`}
              >
                <p className="text-xs font-medium text-slate-900 leading-snug">{item.message}</p>
                <p className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                  {item.type === 'chore_completed'
                    ? 'Completed'
                    : item.type === 'week_rotated'
                      ? 'Weekly rotation'
                      : 'Assigned'}{' '}
                  · {formatRelativeTime(item.createdAtMs)}
                  {isUnread ? ' · Unread' : ''}
                </p>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
