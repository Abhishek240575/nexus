import { useState } from 'react';
import { useAuthStore } from '@/stores/auth.store';

/** Personal invite link. Anyone who signs up through it is recorded as referred by you. */
export default function InviteCard() {
  const { user } = useAuthStore();
  const [copied, setCopied] = useState(false);
  if (!user?.handle) return null;
  const link = `${window.location.origin}/register?ref=${encodeURIComponent(user.handle)}`;

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 2000); }
    catch { window.prompt('Copy your invite link', link); }
  };
  const share = () => {
    if (navigator.share) navigator.share({ title: 'Join me on Nexus', text: 'Join me on Nexus', url: link }).catch(() => undefined);
    else void copy();
  };

  return (
    <div className="rounded-2xl border border-gray-200 dark:border-gray-800 p-4 mb-8">
      <h2 className="text-base font-semibold text-gray-900 dark:text-white">Invite friends</h2>
      <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">People who join through your link are connected to you. It records only who invited whom.</p>
      <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Your invite link"
        className="mt-3 w-full rounded-xl border border-gray-300 dark:border-gray-700 bg-transparent px-3 py-2 text-sm text-gray-900 dark:text-white" />
      <div className="flex gap-2 mt-3">
        <button onClick={copy} className="flex-1 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-full py-2 text-sm font-semibold">{copied ? 'Copied' : 'Copy link'}</button>
        <button onClick={share} className="flex-1 bg-brand text-white rounded-full py-2 text-sm font-semibold">Share</button>
      </div>
    </div>
  );
}
