import { Search, Bell, Mail, Bookmark, BarChart2, Users, Radio, Settings, Swords, TrendingUp, List, Crown, Gift, Shield, Sparkles, Home, User, Lock, ShieldCheck, Building2, CalendarDays } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface NavItem { to: string; icon: LucideIcon; label: string; badge?: 'notifications' | 'messages' }
export interface NavGroup { id: string; label: string | null; items: NavItem[]; collapsible?: boolean }

/** One definition for the desktop sidebar and the mobile menu, so they cannot drift apart. */
export const navGroups = (handle?: string): NavGroup[] => [
  { id: 'main', label: null, items: [
    { to: '/',              icon: Home,     label: 'Home' },
    { to: '/explore',       icon: Search,   label: 'Explore' },
    { to: '/ai',            icon: Sparkles, label: 'Nexus AI' },
    { to: '/notifications', icon: Bell,     label: 'Notifications', badge: 'notifications' },
    { to: '/messages',      icon: Mail,     label: 'Messages',      badge: 'messages' },
  ] },
  { id: 'community', label: 'Community', items: [
    { to: '/communities', icon: Users,      label: 'Communities' },
    { to: '/debates',     icon: Swords,     label: 'Debates' },
    { to: '/spaces',      icon: Radio,      label: 'Spaces' },
    { to: '/orgs',        icon: Building2,  label: 'Organizations' },
    { to: '/trending',    icon: TrendingUp, label: 'Trending' },
  ] },
  { id: 'you', label: 'You', items: [
    { to: `/${handle ?? ''}`, icon: User,    label: 'Profile' },
    { to: '/bookmarks',       icon: Bookmark, label: 'Bookmarks' },
    { to: '/lists',           icon: List,     label: 'Lists' },
  ] },
  { id: 'creator', label: 'Creator', collapsible: true, items: [
    { to: '/analytics', icon: BarChart2, label: 'Analytics' },
    { to: '/events', icon: CalendarDays, label: 'Events' },
    { to: '/reputation', icon: ShieldCheck, label: 'Reputation' },
    { to: '/earnings',  icon: Gift,      label: 'Earnings' },
    { to: '/premium',   icon: Crown,     label: 'Premium' },
  ] },
  { id: 'account', label: 'Account', collapsible: true, items: [
    { to: '/settings',       icon: Settings, label: 'Settings' },
    { to: '/privacy-center', icon: Lock,     label: 'Privacy' },
    { to: '/compliance',     icon: Shield,   label: 'Compliance' },
    { to: '/moderation',     icon: ShieldCheck, label: 'Moderation' },
  ] },
];
