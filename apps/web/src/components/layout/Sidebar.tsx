import { useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { navGroups } from './navConfig';
import { LogOut, Sun, Moon, ChevronDown } from 'lucide-react';
import { useThemeStore } from '@/stores/theme.store';
import { useAuthStore }   from '@/stores/auth.store';
import { authService }    from '@/services/auth.service';
import { disconnectSocket } from '@/services/socket';
import { useNotificationsStore } from '@/stores/notifications.store';
import { api } from '@/services/api.client';
import { useQuery }       from '@tanstack/react-query';
import { notificationsService } from '@/services/notifications.service';
import clsx from 'clsx';

export default function Sidebar() {
  const { user, logout }    = useAuthStore();
  const navigate            = useNavigate();
  const { unreadCount, setUnreadCount } = useNotificationsStore();
  const [unreadMessages, setUnreadMessages] = useState(0);
  useQuery({
    queryKey: ['messages-unread'],
    queryFn: async () => {
      const res = await api.get('/api/messages/unread-count');
      setUnreadMessages(res.data?.data?.count ?? 0);
      return res;
    },
    refetchInterval: 30000,
  });
  const { theme, setTheme, isDark } = useThemeStore();

  useQuery({
    queryKey: ['notifications-unread'],
    queryFn:  async () => {
      const res = await notificationsService.getUnread();
      setUnreadCount(res.data?.data?.count ?? 0);
      return res;
    },
    refetchInterval: 30000,
    enabled: !!user,
  });

  const location = useLocation();
  const groups = navGroups(user?.handle);
  const badges = { notifications: unreadCount, messages: unreadMessages } as const;
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const isGroupActive = (items: { to: string }[]) => items.some((i) => location.pathname === i.to || location.pathname.startsWith(i.to + '/'));

  const startPost = () => {
    navigate('/');
    window.setTimeout(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      document.querySelector<HTMLTextAreaElement>('textarea')?.focus();
    }, 150);
  };

  const handleLogout = async () => {
    try { await authService.logout(); } catch {}
    disconnectSocket();
    logout();
    navigate('/login');
  };

  return (
    <div className="flex flex-col h-full px-3 py-4">
      <div className="px-3 py-2 mb-2 text-2xl font-bold text-brand">Deemona</div>

      <nav className="flex-1 overflow-y-auto scrollbar-hide" aria-label="Main">
        {groups.map((g, gi) => {
          const open = !g.collapsible || !!openGroups[g.id] || isGroupActive(g.items);
          return (
            <div key={g.id} className={gi > 0 ? 'mt-2 pt-2 border-t border-gray-100 dark:border-gray-900' : ''}>
              {g.label && (g.collapsible ? (
                <button onClick={() => setOpenGroups((s) => ({ ...s, [g.id]: !s[g.id] }))} aria-expanded={open}
                  className="hidden xl:flex w-full items-center justify-between px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-gray-500 hover:text-gray-800 dark:hover:text-gray-200">
                  {g.label}<ChevronDown size={14} className={clsx('transition-transform', open && 'rotate-180')} />
                </button>
              ) : (
                <p className="hidden xl:block px-3 pb-0.5 text-xs font-semibold uppercase tracking-wider text-gray-500">{g.label}</p>
              ))}
              {g.collapsible && !open && (
                <button onClick={() => setOpenGroups((s) => ({ ...s, [g.id]: true }))} aria-label={`Show ${g.label}`}
                  className="xl:hidden w-full flex justify-center py-2 text-gray-500 hover:text-brand"><ChevronDown size={18} /></button>
              )}
              {open && (
                <div className="space-y-0.5">
                  {g.items.map(({ to, icon: Icon, label, badge }) => {
                    const count = badge ? badges[badge] : 0;
                    return (
                      <NavLink key={to} to={to} end={to === '/'} title={label}
                        className={({ isActive }) => clsx(
                          'flex items-center gap-4 px-3 py-2 rounded-full text-[15px] transition-colors relative',
                          isActive ? 'font-semibold text-gray-900 dark:text-white bg-gray-100 dark:bg-gray-900'
                                   : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-900')}>
                        <div className="relative">
                          <Icon size={22} />
                          {count > 0 && (
                            <span className="absolute -top-1 -right-1 bg-brand text-white text-xs rounded-full w-4 h-4 flex items-center justify-center font-bold">
                              {count > 9 ? '9+' : count}
                            </span>
                          )}
                        </div>
                        <span className="hidden xl:block">{label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="mt-2 flex-shrink-0">
        <button onClick={startPost} aria-label="Write a post" className="mb-3 bg-brand hover:bg-brand-dark text-white font-semibold py-3 px-6 rounded-full transition-colors xl:w-full text-center">
          <span className="hidden xl:block">Post</span>
          <span className="xl:hidden text-xl">+</span>
        </button>

        {user && (
          <div className="flex items-center gap-3 px-3 py-3 rounded-full hover:bg-gray-100 dark:hover:bg-gray-900 cursor-pointer group">
            <img
              src={user.avatar_url || `https://ui-avatars.com/api/?name=${user.handle}&background=1d9bf0&color=fff`}
              alt={user.handle} className="w-9 h-9 rounded-full object-cover" />
            <div className="hidden xl:flex flex-col flex-1 min-w-0">
              <span className="text-sm font-semibold text-gray-900 dark:text-white truncate">{user.display_name || user.handle}</span>
              <span className="text-xs text-gray-500 truncate">@{user.handle}</span>
            </div>
            <button onClick={handleLogout} className="hidden xl:block opacity-0 group-hover:opacity-100 transition-opacity" title="Log out">
              <LogOut size={16} className="text-gray-400 hover:text-red-500" />
            </button>
          </div>
        )}
      </div>      <NavLink to="/legal" className="px-3 py-1 text-xs text-gray-400 hover:text-brand transition-colors block">
        Legal & Compliance
      </NavLink>
      <button
        onClick={() => setTheme(isDark() ? 'light' : 'dark')}
        className="flex items-center gap-2 px-3 py-2 text-xs text-gray-500 hover:text-brand transition-colors w-full">
        {isDark() ? <Sun size={14} /> : <Moon size={14} />}
        {isDark() ? 'Light mode' : 'Dark mode'}
      </button>
    </div>
  );
}
