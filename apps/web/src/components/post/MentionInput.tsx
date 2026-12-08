import { useState, useRef, useEffect, useCallback } from 'react';
import { api } from '@/services/api.client';

interface MentionUser {
  handle: string;
  display_name: string;
  avatar_url: string | null;
  verified: boolean;
}

interface MentionInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  maxLength?: number;
  textareaRef?: React.RefObject<HTMLTextAreaElement>;
  onResize?: () => void;
}

export default function MentionInput({
  value, onChange, placeholder, autoFocus, maxLength = 1000, textareaRef: externalRef, onResize
}: MentionInputProps) {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const ref = externalRef || internalRef;
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionUsers, setMentionUsers] = useState<MentionUser[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [mentionStart, setMentionStart] = useState(-1);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const autoResize = useCallback(() => {
    const el = ref.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = el.scrollHeight + 'px';
      onResize?.();
    }
  }, [ref, onResize]);

  // Search users when mention query changes
  useEffect(() => {
    if (!mentionQuery || mentionQuery.length < 1) {
      setMentionUsers([]);
      setShowDropdown(false);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await api.get('/api/users/mention-search', { params: { q: mentionQuery, limit: 5 } });
        const users = res.data?.data || [];
        setMentionUsers(users.slice(0, 5));
        setShowDropdown(users.length > 0);
      } catch {
        setMentionUsers([]);
        setShowDropdown(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [mentionQuery]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const text = e.target.value;
    const cursor = e.target.selectionStart;
    onChange(text);
    autoResize();

    // Detect @mention trigger
    const textBeforeCursor = text.slice(0, cursor);
    const mentionMatch = textBeforeCursor.match(/@([a-zA-Z0-9_]*)$/);
    if (mentionMatch) {
      setMentionQuery(mentionMatch[1]);
      setMentionStart(cursor - mentionMatch[0].length);
    } else {
      setMentionQuery('');
      setShowDropdown(false);
      setMentionStart(-1);
    }
  };

  const insertMention = (user: MentionUser) => {
    const textarea = ref.current;
    if (!textarea) return;
    const cursor = textarea.selectionStart;
    const textBeforeMention = value.slice(0, mentionStart);
    const textAfterCursor = value.slice(cursor);
    const newText = textBeforeMention + '@' + user.handle + ' ' + textAfterCursor;
    onChange(newText);
    setShowDropdown(false);
    setMentionQuery('');
    setMentionStart(-1);
    setTimeout(() => {
      textarea.focus();
      const newCursor = mentionStart + user.handle.length + 2;
      textarea.setSelectionRange(newCursor, newCursor);
      autoResize();
    }, 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showDropdown && e.key === 'Escape') {
      setShowDropdown(false);
    }
  };

  return (
    <div className="relative w-full">
      <textarea
        ref={ref}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoFocus={autoFocus}
        maxLength={maxLength}
        rows={1}
        className="w-full bg-transparent text-gray-900 dark:text-white placeholder-gray-500 resize-none outline-none text-base leading-relaxed min-h-[60px]"
        style={{ overflow: 'hidden' }}
      />

      {/* Mention dropdown */}
      {showDropdown && mentionUsers.length > 0 && (
        <div ref={dropdownRef}
          className="absolute z-50 left-0 mt-1 w-64 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl overflow-hidden">
          {mentionUsers.map((user) => (
            <button key={user.handle}
              onMouseDown={e => { e.preventDefault(); insertMention(user); }}
              className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-left">
              <img
                src={user.avatar_url || `https://ui-avatars.com/api/?name=${user.handle}&background=1d9bf0&color=fff&size=32`}
                alt={user.handle}
                className="w-8 h-8 rounded-full object-cover flex-shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                  {user.display_name || user.handle}
                  {user.verified && <span className="ml-1 text-brand">&#10003;</span>}
                </p>
                <p className="text-xs text-gray-500 truncate">@{user.handle}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
