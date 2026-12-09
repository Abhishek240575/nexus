import { useState, useRef, useEffect } from 'react';
import { Link }            from 'react-router-dom';
import { Heart, Repeat2, MessageCircle, Bookmark, Share, MoreHorizontal, Globe, X, Pencil, EyeOff, Calendar,
         UserPlus, VolumeX, Ban, Flag, MessageSquareQuote, Code, ThumbsDown, BarChart2, Eye, Crown } from 'lucide-react';
import { postsService }    from '@/services/posts.service';
import VerifiedBadge       from '@/components/common/VerifiedBadge';
import PollCard from '@/components/post/PollCard';
import { useAuthStore }    from '@/stores/auth.store';
import { formatDistanceToNowStrict } from 'date-fns';
import clsx from 'clsx';
import { api } from '@/services/api.client';
import NotesPanel from './NotesPanel';

interface Post {
  id:             string;
  content:        string | null;
  media_urls:     string[];
  reply_to_id:    string | null;
  quote_of_id:    string | null;
  likes_count:    number;
  reposts_count:  number;
  replies_count:  number;
  views_count:    number;
  created_at:     string;
  edited_at?:     string | null;
  hidden_at?:     string | null;
  scheduled_at?:  string | null;
  is_published?:  boolean;
  under_review?:  boolean;
  reasons?:       string[];
  has_poll?:      boolean;
  has_note?:      boolean;
  thread_root_id?: string | null;
  thread_pos?:    number | null;
  thread_len?:    number | null;
  author_handle:  string;
  author_name:    string | null;
  author_avatar:  string | null;
  author_verified:boolean;
  author_tier:    string;
  author_is_journalist?: boolean;
  is_exclusive?:  boolean;
  is_liked?:      boolean;
  is_reposted?:   boolean;
  is_bookmarked?: boolean;
}

interface PostCardProps {
  post:        Post;
  onDelete?:   (id: string) => void;
  showThread?: boolean;
}

export default function PostCard({ post, onDelete, showThread }: PostCardProps) {
  const { user }       = useAuthStore();
  const [liked,        setLiked]        = useState(post.is_liked       ?? false);
  const [reposted,     setReposted]     = useState(post.is_reposted    ?? false);
  const [bookmarked,   setBookmarked]   = useState(post.is_bookmarked  ?? false);
  const [likesCount,   setLikesCount]   = useState(post.likes_count);
  const [repostsCount, setRepostsCount] = useState(post.reposts_count);
  const [translated,   setTranslated]   = useState<string | null>(null);
  const [translating,  setTranslating]  = useState(false);
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [body, setBody] = useState<string | null>(post.content);
  const [editedAt, setEditedAt] = useState<string | null>(post.edited_at ?? null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [editErr, setEditErr] = useState('');
  const [menuMsg, setMenuMsg]   = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const [showActivity, setShowActivity] = useState(false);
  const [activity,     setActivity]     = useState<any>(null);

  // Close menu on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    };
    if (showMenu) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showMenu]);

  const LANGS = [
    // Indian languages
    { code: 'hi', label: 'हिन्दी',       group: 'Indian' },
    { code: 'ta', label: 'தமிழ்',      group: 'Indian' },
    { code: 'te', label: 'తెలుగు',     group: 'Indian' },
    { code: 'bn', label: 'বাংলা',      group: 'Indian' },
    { code: 'mr', label: 'मराठी',      group: 'Indian' },
    { code: 'gu', label: 'ગુજરાતી',    group: 'Indian' },
    { code: 'kn', label: 'ಕನ್ನಡ',      group: 'Indian' },
    { code: 'ml', label: 'മലയാളം',     group: 'Indian' },
    { code: 'pa', label: 'ਪੰਜਾਬੀ',     group: 'Indian' },
    { code: 'ur', label: 'اردو',       group: 'Indian' },
    { code: 'or', label: 'ଓଡ଼ିଆ',      group: 'Indian' },
    // Global languages
    { code: 'en', label: 'English',    group: 'Global' },
    { code: 'ar', label: 'العربية',    group: 'Global' },
    { code: 'zh', label: '中文',        group: 'Global' },
    { code: 'ru', label: 'Русский',    group: 'Global' },
    { code: 'fa', label: 'فارسی',      group: 'Global' },
    { code: 'es', label: 'Español',    group: 'Global' },
    { code: 'fr', label: 'Français',   group: 'Global' },
    { code: 'de', label: 'Deutsch',    group: 'Global' },
    { code: 'pt', label: 'Português',  group: 'Global' },
    { code: 'nl', label: 'Nederlands', group: 'Global' },
  ];

  const handleTranslate = async (langCode: string) => {
    setShowLangPicker(false);
    if (translating) return;
    setTranslating(true);
    try {
      const res = await api.get(`/api/translate/post/${post.id}`, { params: { target: langCode } });
      setTranslated(res.data?.data?.translated || null);
    } catch {
      setTranslated('Translation failed. Please try again.');
    } finally {
      setTranslating(false);
    }
  };

  const avatarUrl = post.author_avatar ||
    `https://ui-avatars.com/api/?name=${post.author_handle}&background=1d9bf0&color=fff&size=40`;

  const handleLike = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!user) return;
    const prev = liked;
    setLiked(!liked);
    setLikesCount(c => liked ? c - 1 : c + 1);
    try {
      await postsService.likePost(post.id);
    } catch {
      setLiked(prev);
      setLikesCount(c => liked ? c + 1 : c - 1);
    }
  };

  const handleRepost = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!user) return;
    const prev = reposted;
    setReposted(!reposted);
    setRepostsCount(c => reposted ? c - 1 : c + 1);
    try {
      await postsService.repostPost(post.id);
    } catch {
      setReposted(prev);
      setRepostsCount(c => reposted ? c + 1 : c - 1);
    }
  };

  const handleBookmark = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!user) return;
    setBookmarked(b => !b);
    try {
      await postsService.bookmarkPost(post.id);
    } catch {
      setBookmarked(b => !b);
    }
  };

  const startEdit = (e: React.MouseEvent) => { e.preventDefault(); setShowMenu(false); setDraft(body ?? ''); setEditErr(''); setEditing(true); };
  const saveEdit = async () => {
    if (saving) return;
    setSaving(true); setEditErr('');
    try {
      const res = await postsService.updatePost(post.id, draft);
      const p = res.data?.data;
      setBody(p?.content ?? draft.trim());
      if (p?.edited_at) setEditedAt(p.edited_at);
      setEditing(false);
      if (p?.moderation_status === 'under_review') {
        setMenuMsg(p.message || 'Your edit is under review. The post is hidden until it is approved.');
        setTimeout(() => setMenuMsg(''), 8000);
      }
    } catch (err: any) {
      setEditErr(err?.response?.data?.error || err?.response?.data?.message || 'Could not save your changes.');
    } finally { setSaving(false); }
  };

  const [schedAt, setSchedAt] = useState<string | null>(post.is_published === false && post.scheduled_at ? post.scheduled_at : null);
  const publishNow = async (e: React.MouseEvent) => {
    e.preventDefault(); setShowMenu(false);
    try {
      const r = await postsService.reschedulePost(post.id, null);
      if (r.data?.data?.is_published) onDelete?.(post.id); // leaves the Scheduled list
      else { setMenuMsg('Held for review: it will publish once a moderator approves it.'); setTimeout(() => setMenuMsg(''), 5000); }
    } catch (err: any) { setMenuMsg(err?.response?.data?.error || 'Could not publish now.'); setTimeout(() => setMenuMsg(''), 4000); }
  };
  const reschedule = async (e: React.MouseEvent) => {
    e.preventDefault(); setShowMenu(false);
    const cur = schedAt ? new Date(schedAt) : new Date(Date.now() + 3600e3);
    cur.setMinutes(cur.getMinutes() - cur.getTimezoneOffset());
    const v = window.prompt('New publish time (YYYY-MM-DD HH:MM, your time zone)', cur.toISOString().slice(0, 16).replace('T', ' '));
    if (!v) return;
    try {
      const r = await postsService.reschedulePost(post.id, new Date(v.replace(' ', 'T')).toISOString());
      setSchedAt(r.data?.data?.scheduled_at ?? schedAt);
    } catch (err: any) { setMenuMsg(err?.response?.data?.error || 'Could not reschedule.'); setTimeout(() => setMenuMsg(''), 4000); }
  };

  const handleHide = async (e: React.MouseEvent) => {
    e.preventDefault();
    setShowMenu(false);
    const restoring = !!post.hidden_at;
    try {
      await (restoring ? postsService.unhidePost(post.id) : postsService.hidePost(post.id));
      onDelete?.(post.id); // leaves this list: hidden posts move to the Hidden tab, restored ones back to Posts
    } catch {
      setMenuMsg(restoring ? 'Could not restore the post. Try again.' : 'Could not hide the post. Try again.');
      setTimeout(() => setMenuMsg(''), 3000);
    }
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.preventDefault();
    setShowMenu(false);
    if (!confirm('Delete this post? This cannot be undone.')) return;
    try {
      await postsService.deletePost(post.id);
      onDelete?.(post.id);
    } catch {
      setMenuMsg('Could not delete the post. Try again.');
      setTimeout(() => setMenuMsg(''), 3000);
    }
  };

  const handleMenuAction = async (e: React.MouseEvent, action: string) => {
    e.preventDefault();
    setShowMenu(false);
    switch (action) {
      case 'not_interested':
        setMenuMsg("Got it — we'll show fewer posts like this");
        setTimeout(() => setMenuMsg(''), 3000);
        break;
      case 'follow':
        try {
          await api.post(`/api/users/${post.author_handle}/follow`);
          setMenuMsg(`Following @${post.author_handle}`);
        } catch { setMenuMsg('Failed to follow'); }
        setTimeout(() => setMenuMsg(''), 3000);
        break;
      case 'mute':
        setMenuMsg(`@${post.author_handle} muted`);
        setTimeout(() => setMenuMsg(''), 3000);
        break;
      case 'block':
        if (confirm(`Block @${post.author_handle}?`)) {
          try {
            await api.post(`/api/users/${post.author_handle}/block`);
            setMenuMsg(`@${post.author_handle} blocked`);
          } catch { setMenuMsg('Failed to block'); }
          setTimeout(() => setMenuMsg(''), 3000);
        }
        break;
      case 'report':
        setMenuMsg('Report submitted — thank you');
        setTimeout(() => setMenuMsg(''), 3000);
        break;
      case 'embed': {
        const embedCode = `<blockquote class="deemona-post"><a href="${window.location.origin}/${post.author_handle}/post/${post.id}">@${post.author_handle}: ${post.content?.slice(0, 100)}</a></blockquote>`;
        await navigator.clipboard.writeText(embedCode);
        setMenuMsg('Embed code copied!');
        setTimeout(() => setMenuMsg(''), 3000);
        break;
      }
      case 'activity': {
        try {
          const res = await api.get(`/api/lists/activity/${post.id}`);
          setActivity(res.data?.data);
          setShowActivity(true);
        } catch { setMenuMsg('Could not load activity'); setTimeout(() => setMenuMsg(''), 2000); }
        break;
      }
    }
  };

  const handleShare = async (e: React.MouseEvent) => {
    e.preventDefault();
    const url = `${window.location.origin}/${post.author_handle}/post/${post.id}`;
    if (navigator.share) {
      await navigator.share({ title: `Post by @${post.author_handle}`, url });
    } else {
      await navigator.clipboard.writeText(url);
      alert('Link copied to clipboard!');
    }
  };

  const renderContent = (content: string) => {
    const parts = content.split(/(#[a-zA-Z0-9_]+|@[a-zA-Z0-9_]+)/g);
    return parts.map((part, i) => {
      if (part.startsWith('#')) {
        return (
          <Link key={i} to={`/hashtag/${part.slice(1)}`}
            className="text-brand hover:underline" onClick={e => e.stopPropagation()}>
            {part}
          </Link>
        );
      }
      if (part.startsWith('@')) {
        return (
          <Link key={i} to={`/${part.slice(1)}`}
            className="text-brand hover:underline" onClick={e => e.stopPropagation()}>
            {part}
          </Link>
        );
      }
      return <span key={i}>{part}</span>;
    });
  };

  return (
    <Link to={`/${post.author_handle}/post/${post.id}`}
      className="block border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-900/50 transition-colors"
    >
      <div className="flex gap-3 px-4 py-3">
        {/* Avatar + thread line */}
        <div className="flex flex-col items-center">
          <Link to={`/${post.author_handle}`} onClick={e => e.stopPropagation()}>
            <img src={avatarUrl} alt={post.author_handle}
              className="w-10 h-10 rounded-full object-cover flex-shrink-0" />
          </Link>
          {showThread && <div className="w-0.5 flex-1 bg-gray-200 dark:bg-gray-700 mt-1" />}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 mb-0.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <Link to={`/${post.author_handle}`}
                className="font-semibold text-sm text-gray-900 dark:text-white hover:underline truncate"
                onClick={e => e.stopPropagation()}>
                {post.author_name || post.author_handle}
              </Link>
              {post.author_verified && (
                <VerifiedBadge tier={post.author_tier} size={14} />
              )}
              {post.author_is_journalist && (
                <span title="Verified journalist" className="text-xs bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded font-medium">Press</span>
              )}
              <span className="text-gray-500 text-sm truncate">@{post.author_handle}</span>
              <span className="text-gray-400 text-sm flex-shrink-0">·</span>
              <span className="text-gray-500 text-sm flex-shrink-0">
                {(() => {
                  const d = new Date(post.created_at);
                  const now = new Date();
                  const diffMs = now.getTime() - d.getTime();
                  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
                  const full = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
                  if (diffDays < 1) return <span title={full}>{formatDistanceToNowStrict(d, { addSuffix: false })} ago</span>;
                  if (diffDays < 7) return <span title={full}>{formatDistanceToNowStrict(d, { addSuffix: false })} ago</span>;
                  return <span title={full}>{d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: diffDays > 365 ? 'numeric' : undefined })}</span>;
                })()}
              </span>
              {schedAt && <span className="text-brand text-xs flex-shrink-0">· 🗓 {new Date(schedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{post.under_review ? ' · in review' : ''}</span>}
              {editedAt && <span className="text-gray-400 text-xs flex-shrink-0" title={'Edited ' + new Date(editedAt).toLocaleString('en-IN')}>· edited</span>}
            </div>
            <div className="relative flex-shrink-0" ref={menuRef}>
              <button onClick={e => { e.preventDefault(); setShowMenu(s => !s); }}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
                <MoreHorizontal size={16} />
              </button>
              {showMenu && (
                <div className="absolute right-0 top-6 z-50 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-xl w-56 py-1 overflow-hidden">
                  <MenuItem icon={ThumbsDown} label="Not interested" onClick={e => handleMenuAction(e, 'not_interested')} />
                  {user?.handle !== post.author_handle && (
                    <MenuItem icon={UserPlus} label={`Follow @${post.author_handle}`} onClick={e => handleMenuAction(e, 'follow')} />
                  )}
                  {user?.handle !== post.author_handle && (
                    <MenuItem icon={VolumeX} label={`Mute @${post.author_handle}`} onClick={e => handleMenuAction(e, 'mute')} />
                  )}
                  {user?.handle !== post.author_handle && (
                    <MenuItem icon={Ban} label={`Block @${post.author_handle}`} onClick={e => handleMenuAction(e, 'block')} danger />
                  )}
                  <div className="border-t border-gray-100 dark:border-gray-800 my-1" />
                  <MenuItem icon={MessageSquareQuote} label="Add or rate context" onClick={e => { e.preventDefault(); e.stopPropagation(); setShowMenu(false); setNotesOpen(true); }} />
                  <MenuItem icon={Flag} label="Report post" onClick={e => handleMenuAction(e, 'report')} danger />
                  <MenuItem icon={Code} label="Embed post" onClick={e => handleMenuAction(e, 'embed')} />
                  <MenuItem icon={BarChart2} label="View post activity" onClick={e => handleMenuAction(e, 'activity')} />
                  {user?.handle === post.author_handle && (
                    <>
                      <div className="border-t border-gray-100 dark:border-gray-800 my-1" />
                      {schedAt && <MenuItem icon={Calendar} label="Publish now" onClick={publishNow} />}
                      {schedAt && <MenuItem icon={Calendar} label="Reschedule" onClick={reschedule} />}
                      {!!body && <MenuItem icon={Pencil} label="Edit post" onClick={startEdit} />}
                      <MenuItem icon={EyeOff} label={post.hidden_at ? 'Unhide post' : 'Hide post'} onClick={handleHide} />
                      <MenuItem icon={X} label="Delete post" onClick={handleDelete} danger />
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Post text */}
          {post.is_exclusive && !post.content ? (
            <div className="border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/10 rounded-xl p-4 mb-2 text-center">
              <Crown size={20} className="text-amber-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-gray-900 dark:text-white mb-1">Exclusive content</p>
              <p className="text-xs text-gray-500 mb-3">Subscribe to {post.author_name || post.author_handle} to read this post</p>
              <a href={`/${post.author_handle}`}
                className="inline-flex items-center gap-1.5 bg-amber-500 text-white px-4 py-1.5 rounded-full text-xs font-semibold hover:bg-amber-600 transition-colors">
                <Crown size={12} /> View subscription
              </a>
            </div>
          ) : editing ? (
            <div className="mb-2" onClick={(e) => e.preventDefault()}>
              <textarea value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus rows={4} aria-label="Edit post"
                className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-transparent p-2 text-sm text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-brand/30" />
              {editErr && <p role="alert" className="text-xs text-red-500 mt-1">{editErr}</p>}
              <div className="flex justify-end gap-2 mt-2">
                <button type="button" onClick={() => setEditing(false)} className="px-3 py-1 rounded-full text-sm text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800">Cancel</button>
                <button type="button" onClick={saveEdit} disabled={saving || (!draft.trim() && !(post.media_urls?.length))} className="px-4 py-1 rounded-full text-sm bg-brand text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
              </div>
            </div>
          ) : body && (
            <p className="text-sm text-gray-900 dark:text-white leading-relaxed mb-2">
              {post.is_exclusive && (
                <span className="inline-flex items-center gap-1 text-xs text-amber-600 bg-amber-50 dark:bg-amber-900/20 px-1.5 py-0.5 rounded mr-1.5 mb-1">
                  <Crown size={10} /> Exclusive
                </span>
              )}
              {renderContent(body)}
            </p>
          )}
          {!editing && (post.has_note || notesOpen) && <NotesPanel postId={post.id} compose={notesOpen} isAuthor={user?.handle === post.author_handle} signedIn={!!user} />}
          {!editing && post.has_poll && <PollCard postId={post.id} isAuthor={user?.handle === post.author_handle} signedIn={!!user} />}
          {!editing && post.thread_len && post.thread_len > 1 && (
            <p className="text-xs text-brand -mt-1 mb-2">
              🧵 Thread · {post.thread_pos ?? 1}/{post.thread_len}{' '}
              {(post.thread_pos ?? 1) === 1
                ? <span className="text-gray-400">· open to read all {post.thread_len} posts</span>
                : <Link to={`/${post.author_handle}/post/${post.thread_root_id}`} onClick={e => e.stopPropagation()} className="underline">Start of thread</Link>}
            </p>
          )}
          {!editing && post.reasons && post.reasons.length > 0 && (
            <p className="text-[11px] text-gray-400 -mt-1 mb-2" title="Why you're seeing this">Why this: {post.reasons.join(' · ')}</p>
          )}

          {/* Translation */}
          {translated && (
            <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-xl px-3 py-2 mb-2">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-blue-500 font-medium flex items-center gap-1">
                  <Globe size={10} /> Translated
                </span>
                <button onClick={e => { e.preventDefault(); setTranslated(null); }} className="text-blue-400 hover:text-blue-600">
                  <X size={12} />
                </button>
              </div>
              <p className="text-sm text-gray-900 dark:text-white leading-relaxed">{translated}</p>
            </div>
          )}

          {/* Language picker */}
          {showLangPicker && (
            <div className="mb-2 border border-gray-100 dark:border-gray-800 rounded-2xl overflow-hidden">
              {/* Indian */}
              <div className="px-3 pt-2 pb-1">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">Indian Languages</p>
                <div className="flex flex-wrap gap-1.5">
                  {LANGS.filter(l => l.group === 'Indian').map(l => (
                    <button key={l.code} onClick={e => { e.preventDefault(); handleTranslate(l.code); }}
                      className="text-xs bg-gray-100 dark:bg-gray-800 hover:bg-brand hover:text-white text-gray-700 dark:text-gray-300 px-2.5 py-1 rounded-full transition-colors">
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="border-t border-gray-100 dark:border-gray-800 px-3 pt-2 pb-2">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">Global Languages</p>
                <div className="flex flex-wrap gap-1.5">
                  {LANGS.filter(l => l.group === 'Global').map(l => (
                    <button key={l.code} onClick={e => { e.preventDefault(); handleTranslate(l.code); }}
                      className="text-xs bg-gray-100 dark:bg-gray-800 hover:bg-brand hover:text-white text-gray-700 dark:text-gray-300 px-2.5 py-1 rounded-full transition-colors">
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Action feedback toast */}
          {menuMsg && (
            <div className="bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-xs px-3 py-1.5 rounded-full mb-2 inline-block">
              {menuMsg}
            </div>
          )}

          {/* Post activity modal */}
          {showActivity && activity && (
            <div className="border border-gray-200 dark:border-gray-700 rounded-2xl p-4 mb-2 bg-gray-50 dark:bg-gray-900/50"
              onClick={e => e.preventDefault()}>
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-1.5">
                  <BarChart2 size={14} className="text-brand" /> Post Activity
                </p>
                <button onClick={e => { e.preventDefault(); setShowActivity(false); }} className="text-gray-400 hover:text-gray-600">
                  <X size={14} />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { icon: Eye,            label: 'Views',     value: activity.views },
                  { icon: Heart,          label: 'Likes',     value: activity.likes },
                  { icon: Repeat2,        label: 'Reposts',   value: activity.reposts },
                  { icon: MessageCircle,  label: 'Replies',   value: activity.replies },
                  { icon: Bookmark,       label: 'Bookmarks', value: activity.bookmarks },
                  { icon: BarChart2,      label: 'Engage %',  value: `${activity.engagement_rate}%` },
                ].map(({ icon: Icon, label, value }) => (
                  <div key={label} className="text-center">
                    <Icon size={14} className="text-brand mx-auto mb-1" />
                    <p className="text-base font-bold text-gray-900 dark:text-white">{value}</p>
                    <p className="text-xs text-gray-500">{label}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Media */}
          {post.media_urls?.length > 0 && (() => {
            const firstUrl = post.media_urls[0];
            const isVideo = firstUrl.match(/\.(mp4|mov|webm)(\?|$)/i) ||
                            firstUrl.includes('/videos/');
            if (isVideo) {
              return (
                <div className="mb-2 rounded-xl overflow-hidden bg-black">
                  <video
                    src={firstUrl}
                    controls
                    playsInline
                    preload="metadata"
                    className="w-full max-h-72 rounded-xl"
                    style={{ aspectRatio: '9/16', maxHeight: '20rem', objectFit: 'contain' }}
                  />
                </div>
              );
            }
            return (
              <div className={clsx('grid gap-1 mb-2 rounded-xl overflow-hidden',
                post.media_urls.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}>
                {post.media_urls.slice(0, 4).map((url, i) => (
                  <img key={i} src={url} alt="" className="w-full object-cover max-h-64" />
                ))}
              </div>
            );
          })()}

          {/* Actions */}
          <div className="flex items-center justify-between mt-1 -ml-2 max-w-xs">
            <ActionBtn icon={MessageCircle} count={post.replies_count}
              title="Reply" onClick={e => { e.preventDefault(); e.stopPropagation(); window.location.href = `/${post.author_handle}/post/${post.id}`; }} />
            <ActionBtn icon={Repeat2} count={repostsCount} active={reposted}
              activeColor="text-green-500" title="Repost" onClick={handleRepost} />
            <ActionBtn icon={Heart} count={likesCount} active={liked}
              activeColor="text-pink-500" title="Like" onClick={handleLike} />
            <ActionBtn icon={Bookmark} count={0} active={bookmarked}
              activeColor="text-brand" title="Bookmark" onClick={handleBookmark} showCount={false} />
            <button
              onClick={e => { e.preventDefault(); setShowLangPicker(s => !s); setTranslated(null); }}
              title="Translate"
              className={`p-2 rounded-full transition-colors ${showLangPicker ? 'text-brand bg-blue-50 dark:bg-blue-900/20' : 'text-gray-500 hover:text-brand hover:bg-blue-50 dark:hover:bg-blue-900/20'}`}>
              {translating ? <span className="text-xs">…</span> : <Globe size={16} />}
            </button>
            <button
              onClick={handleShare}
              title="Share"
              className="p-2 rounded-full text-gray-500 hover:text-brand hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors">
              <Share size={16} />
            </button>
          </div>
        </div>
      </div>
    </Link>
  );
}

function ActionBtn({ icon: Icon, count, active, activeColor, onClick, showCount = true, title }: {
  icon: any; count: number; active?: boolean; activeColor?: string; title?: string;
  onClick: (e: React.MouseEvent) => void; showCount?: boolean;
}) {
  return (
    <button onClick={onClick} title={title}
      className={clsx(
        'flex items-center gap-1.5 p-2 rounded-full transition-colors text-sm',
        active ? activeColor : 'text-gray-500',
        'hover:bg-gray-100 dark:hover:bg-gray-800'
      )}>
      <Icon size={16} className={active ? activeColor : ''} />
      {showCount && count > 0 && (
        <span className={clsx('text-xs', active ? activeColor : 'text-gray-500')}>
          {count >= 1000 ? `${(count / 1000).toFixed(1)}k` : count}
        </span>
      )}
    </button>
  );
}

function MenuItem({ icon: Icon, label, onClick, danger }: {
  icon: any; label: string; onClick: (e: React.MouseEvent) => void; danger?: boolean;
}) {
  return (
    <button onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-gray-50 dark:hover:bg-gray-800 ${
        danger ? 'text-red-500 hover:text-red-600' : 'text-gray-900 dark:text-white'
      }`}>
      <Icon size={15} />
      {label}
    </button>
  );
}
