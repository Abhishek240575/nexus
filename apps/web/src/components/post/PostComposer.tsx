import { useState, useRef } from 'react';
import PostAs from '@/components/org/PostAs';
import { Image, Smile, BarChart2, Calendar, X, Plus, Trash2, Video, ListPlus, Mic, Square } from 'lucide-react';
import { useDictation } from '@/hooks/useDictation';
import { useAuthStore }   from '@/stores/auth.store';
import { postsService }   from '@/services/posts.service';
import { pollsService }   from '@/services/polls.service';
import { useQueryClient } from '@tanstack/react-query';
import EmojiPicker        from 'emoji-picker-react';
import MentionInput from '@/components/post/MentionInput';
import AIWritingAssistant from '@/components/post/AIWritingAssistant';
import { mediaService }   from '@/services/media.service';

interface PostComposerProps {
  replyToId?:   string;
  onPosted?:    () => void;
  placeholder?: string;
  autoFocus?:   boolean;
}
interface PollOption { text: string; }

const POST_LANGUAGES = [
  { code: 'auto', label: 'Auto-detect' }, { code: 'en', label: 'English' },
  { code: 'hi',   label: 'Hindi' },       { code: 'ta', label: 'Tamil' },
  { code: 'te',   label: 'Telugu' },      { code: 'bn', label: 'Bengali' },
  { code: 'mr',   label: 'Marathi' },     { code: 'gu', label: 'Gujarati' },
  { code: 'kn',   label: 'Kannada' },     { code: 'ml', label: 'Malayalam' },
  { code: 'pa',   label: 'Punjabi' },     { code: 'ur', label: 'Urdu' },
  { code: 'or',   label: 'Odia' },        { code: 'ar', label: 'Arabic' },
  { code: 'zh',   label: 'Mandarin' },    { code: 'ru', label: 'Russian' },
  { code: 'fa',   label: 'Farsi' },       { code: 'es', label: 'Spanish' },
  { code: 'fr',   label: 'French' },      { code: 'de', label: 'German' },
  { code: 'pt',   label: 'Portuguese' },  { code: 'nl', label: 'Dutch' },
];

const toLocalInput = (ms: number) => { const d = new Date(ms); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const fmtWhen = (local: string) => new Date(local).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default function PostComposer({ replyToId, onPosted, placeholder = "What's happening?", autoFocus }: PostComposerProps) {
  const { user }    = useAuthStore();
  const queryClient = useQueryClient();
  const [content,    setContent]    = useState('');
  const [submitting, setSubmitting] = useState('');
  const [error,      setError]      = useState('');
  const [notice,     setNotice]     = useState('');
  const [scheduleAt, setScheduleAt] = useState('');      // local "YYYY-MM-DDTHH:mm" from the picker
  const [showSchedule, setShowSchedule] = useState(false);
  const [postAs,     setPostAs]     = useState('');
  const [more,       setMore]       = useState<string[]>([]);   // extra posts of a thread (after the main box)
  const textareaRef  = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const autoResize = () => {
    const el = textareaRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
  };

  const [mediaFiles,    setMediaFiles]    = useState<File[]>([]);
  const [mediaPreviews, setMediaPreviews] = useState<string[]>([]);
  const [uploading,     setUploading]     = useState(false);
  const [uploadPct,     setUploadPct]     = useState(0);
  const [videoFile,     setVideoFile]     = useState<File | null>(null);
  const [videoPreview,  setVideoPreview]  = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoError,    setVideoError]    = useState('');
  const [showEmoji,     setShowEmoji]     = useState(false);
  const [showPoll,      setShowPoll]      = useState(false);
  const [pollOptions,   setPollOptions]   = useState<PollOption[]>([{ text: '' }, { text: '' }]);
  const [pollHours,     setPollHours]     = useState(24);
  const [postLang,      setPostLang]      = useState('auto');
  const [showLangMenu,  setShowLangMenu]  = useState(false);
  const dictation = useDictation(postLang, (text) => { setContent((prev) => (prev && !/\s$/.test(prev) ? prev + ' ' : prev) + text); setTimeout(() => autoResize(), 0); });

  const PAID_TIERS = ['plus', 'pro', 'enterprise'];
  const canUploadVideo = PAID_TIERS.includes(user?.premium_tier || '');
  const selectedLangLabel = POST_LANGUAGES.find(l => l.code === postLang)?.label || 'Auto';

  const handleSubmit = async () => {
    if (submitting) return;
    if (!content.trim() && mediaFiles.length === 0 && !showPoll && !videoFile) return;
    setSubmitting('Posting...'); setError(''); setNotice(''); setUploadPct(0);
    try {
      let media_urls: string[] = [];
      if (videoFile) {
        setUploading(true);
        const { public_url } = await mediaService.uploadMedia(videoFile, setUploadPct);
        media_urls = [public_url];
        setUploading(false);
      } else if (mediaFiles.length > 0) {
        setUploading(true);
        media_urls = await Promise.all(mediaFiles.map(async f => {
          const { public_url } = await mediaService.uploadMedia(f);
          return public_url;
        }));
        setUploading(false);
      }
      if (more.length > 0 && !replyToId) {
        const parts = [content.trim(), ...more.map((m) => m.trim())];
        if (parts.some((t) => !t) && !(mediaFiles.length || videoFile)) { setError('Every post in a thread needs some text.'); setSubmitting(''); return; }
        const tr = await postsService.createThread({
          posts: parts.map((t, i) => ({ content: t || null, media_urls: i === 0 ? media_urls : [] })),
          language: postLang === 'auto' ? undefined : postLang, org_handle: postAs || undefined,
        });
        if (tr?.data?.data?.moderation_status === 'under_review') setNotice(tr.data.data.message || 'Part of your thread is under review.');
        else setNotice(`Thread posted (${tr?.data?.data?.count ?? parts.length} posts).`);
        setContent(''); setMore([]); setMediaFiles([]); setMediaPreviews([]); setVideoFile(null); setVideoPreview(null);
        queryClient.invalidateQueries({ queryKey: ['feed'] });
        onPosted?.();
        return;
      }
      if (showPoll && !replyToId) {
        const opts = pollOptions.map((o) => o.text.trim()).filter(Boolean);
        if (!content.trim()) { setError('Ask a question for your poll.'); setSubmitting(''); return; }
        if (opts.length < 2) { setError('Add at least 2 poll options.'); setSubmitting(''); return; }
        const pr = await pollsService.create({ content: content.trim(), options: opts, hours: pollHours, language: postLang === 'auto' ? undefined : postLang, org_handle: postAs || undefined });
        if (pr?.data?.data?.moderation_status === 'under_review') setNotice(pr.data.data.message || 'Your poll is under review and will appear once approved.');
        setContent(''); setShowPoll(false); setPollOptions([{ text: '' }, { text: '' }]); setMore([]);
        queryClient.invalidateQueries({ queryKey: ['feed'] });
        onPosted?.();
        return;
      }
      const res = await postsService.createPost({
        content: content.trim() || null, reply_to_id: replyToId,
        media_urls, language: postLang === 'auto' ? undefined : postLang,
        org_handle: postAs || undefined,
        scheduled_at: scheduleAt && !replyToId ? new Date(scheduleAt).toISOString() : undefined,
      });
      if (res?.data?.data?.scheduled) {
        setNotice(`Scheduled for ${fmtWhen(scheduleAt)}. Find it under Scheduled on your profile.`);
      }
      setScheduleAt(''); setShowSchedule(false);
      if (res?.data?.data?.moderation_status === 'under_review') {
        setNotice(res.data.data.message || 'Your post is under review and will be published once approved.');
      }
      setContent(''); setMediaFiles([]); setMediaPreviews([]);
      setVideoFile(null); setVideoPreview(null); setVideoDuration(0);
      setShowPoll(false); setShowEmoji(false); setShowLangMenu(false);
      setPollOptions([{ text: '' }, { text: '' }]);
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      onPosted?.();
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Could not post.');
    } finally { setSubmitting(''); setUploading(false); setUploadPct(0); }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSubmit();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 4 - mediaFiles.length);
    setMediaFiles([...mediaFiles, ...files].slice(0, 4));
    setMediaPreviews([...mediaPreviews, ...files.map(f => URL.createObjectURL(f))].slice(0, 4));
    e.target.value = '';
  };

  const removeMedia = (idx: number) => {
    setMediaFiles(prev    => prev.filter((_, i) => i !== idx));
    setMediaPreviews(prev => prev.filter((_, i) => i !== idx));
  };

  const handleVideoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVideoError('');
    if (!['video/mp4', 'video/quicktime', 'video/webm'].includes(file.type)) {
      setVideoError('Only MP4, MOV, or WebM supported.'); return;
    }
    if (file.size > 50 * 1024 * 1024) { setVideoError('Max 50MB.'); return; }
    const url = URL.createObjectURL(file);
    const vid = document.createElement('video');
    vid.preload = 'metadata';
    vid.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      if (vid.duration > 30) { setVideoError('Video must be 30 seconds or shorter.'); return; }
      setVideoDuration(Math.round(vid.duration));
      setVideoFile(file);
      setVideoPreview(URL.createObjectURL(file));
      setMediaFiles([]); setMediaPreviews([]);
    };
    vid.src = url;
    e.target.value = '';
  };

  const removeVideo = () => { setVideoFile(null); setVideoPreview(null); setVideoDuration(0); setVideoError(''); };

  const TIER_LIMITS: Record<string, number> = { free: 280, plus: 1000, pro: 1000, enterprise: 1000 };
  const MAX    = TIER_LIMITS[user?.premium_tier || 'free'] || 280;
  const remain = MAX - content.length;
  const pct    = Math.min((content.length / MAX) * 100, 100);
  const canPost = (content.trim().length > 0 || mediaFiles.length > 0 || showPoll || !!videoFile) && remain >= 0 && !submitting && more.every((m) => m.length <= MAX);

  if (!user) return null;

  return (
    <div className="border-b border-gray-100 dark:border-gray-800 px-4 py-3">
      <div className="flex gap-3">
        <img src={user.avatar_url || `https://ui-avatars.com/api/?name=${user.handle}&background=1d9bf0&color=fff&size=40`}
          alt={user.handle} className="w-10 h-10 rounded-full flex-shrink-0 object-cover" />

        <div className="flex-1 min-w-0">
          <MentionInput value={content} onChange={setContent} placeholder={placeholder} autoFocus={autoFocus} textareaRef={textareaRef} onResize={autoResize} />

          {(dictation.listening || dictation.error) && (
            <p role="status" aria-live="polite" className={`mt-1 text-xs ${dictation.error ? 'text-red-600' : 'text-gray-500'}`}>
              {dictation.error || (dictation.interim ? `Listening: ${dictation.interim}` : 'Listening… speak now. Tap the square to stop.')}
            </p>
          )}

          {more.map((m, i) => (
            <div key={i} className="mt-2 pl-3 border-l-2 border-brand/40">
              <div className="flex items-center justify-between text-xs text-gray-500 mb-1">
                <span>Post {i + 2} of {more.length + 1}</span>
                <button onClick={() => setMore((p) => p.filter((_, j) => j !== i))} className="hover:text-red-500" aria-label={`Remove post ${i + 2}`}><X size={14} /></button>
              </div>
              <textarea value={m} rows={2} maxLength={MAX} placeholder="Continue the thread…"
                onChange={(e) => setMore((p) => p.map((x, j) => (j === i ? e.target.value : x)))}
                className="w-full resize-none rounded-xl border border-gray-200 dark:border-gray-700 bg-transparent px-3 py-2 text-[15px] text-gray-900 dark:text-white outline-none focus:border-brand" />
              <p className={`text-right text-xs ${MAX - m.length < 20 ? 'text-amber-500' : 'text-gray-400'}`}>{MAX - m.length}</p>
            </div>
          ))}
          {notice     && <p className="text-amber-600 dark:text-amber-400 text-sm mb-2" role="status">{notice}</p>}
          {showSchedule && !replyToId && (
            <div className="flex flex-wrap items-center gap-2 mb-2 p-2 rounded-xl border border-gray-200 dark:border-gray-700">
              <label htmlFor="schedule-at" className="text-sm text-gray-600 dark:text-gray-400">Publish at</label>
              <input id="schedule-at" type="datetime-local" value={scheduleAt} min={toLocalInput(Date.now() + 5 * 60000)} max={toLocalInput(Date.now() + 60 * 864e5)}
                onChange={(e) => setScheduleAt(e.target.value)}
                className="text-sm border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1 bg-white dark:bg-black text-gray-900 dark:text-white" />
              {scheduleAt && <button onClick={() => { setScheduleAt(''); }} className="text-xs text-gray-500 hover:text-red-500">Clear</button>}
              <span className="text-xs text-gray-400 w-full">5 minutes to 60 days ahead, in your time zone.</span>
            </div>
          )}
          {scheduleAt && !showSchedule && (
            <p className="text-xs text-brand mb-2">🗓 Will publish {fmtWhen(scheduleAt)} · <button className="underline" onClick={() => setShowSchedule(true)}>change</button></p>
          )}
          {error      && <p className="text-red-500 text-sm mb-2">{error}</p>}
          {videoError && <p className="text-red-500 text-sm mb-2">{videoError}</p>}

          {/* Video preview */}
          {videoPreview && (
            <div className="relative rounded-2xl overflow-hidden mb-3 bg-black">
              <video src={videoPreview} controls className="w-full max-h-64 rounded-2xl" />
              <div className="absolute top-2 left-2 bg-black/70 text-white text-xs px-2 py-0.5 rounded-full">
                {videoDuration}s
              </div>
              <button onClick={removeVideo} className="absolute top-2 right-2 bg-black/60 text-white rounded-full p-0.5 hover:bg-black/80">
                <X size={14} />
              </button>
            </div>
          )}

          {/* Upload progress */}
          {uploading && uploadPct > 0 && (
            <div className="mb-3">
              <div className="h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                <div className="h-full bg-brand transition-all duration-300 rounded-full" style={{ width: `${uploadPct}%` }} />
              </div>
              <p className="text-xs text-gray-400 mt-1">Uploading... {uploadPct}%</p>
            </div>
          )}

          {/* Image previews */}
          {mediaPreviews.length > 0 && (
            <div className="grid grid-cols-2 gap-2 mb-3">
              {mediaPreviews.map((url, i) => (
                <div key={i} className="relative rounded-xl overflow-hidden aspect-video">
                  <img src={url} alt="" className="w-full h-full object-cover" />
                  <button onClick={() => removeMedia(i)} className="absolute top-1.5 right-1.5 bg-black/60 text-white rounded-full p-0.5 hover:bg-black/80">
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Poll */}
          {showPoll && (
            <div className="border border-gray-200 dark:border-gray-700 rounded-2xl p-3 mb-3 space-y-2">
              <p className="text-sm font-semibold text-gray-900 dark:text-white">Poll</p>
              {pollOptions.map((opt, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input value={opt.text} placeholder={`Option ${i + 1}`}
                    onChange={e => { const o = [...pollOptions]; o[i].text = e.target.value; setPollOptions(o); }}
                    className="flex-1 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-1.5 text-sm bg-white dark:bg-black text-gray-900 dark:text-white outline-none focus:border-brand" />
                  {i > 1 && (
                    <button onClick={() => setPollOptions(prev => prev.filter((_, j) => j !== i))} className="text-gray-400 hover:text-red-500">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}
              {pollOptions.length < 4 && (
                <button onClick={() => setPollOptions(prev => [...prev, { text: '' }])} className="flex items-center gap-1 text-brand text-sm hover:underline">
                  <Plus size={14} /> Add option
                </button>
              )}
              <div className="flex items-center gap-2 pt-1">
                <span className="text-xs text-gray-500">Duration:</span>
                {[24, 48, 72, 168].map(h => (
                  <button key={h} onClick={() => setPollHours(h)}
                    className={`text-xs px-2 py-0.5 rounded-full transition-colors ${pollHours === h ? 'bg-brand text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}>
                    {h < 48 ? `${h}h` : `${h / 24}d`}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Emoji */}
          {showEmoji && (
            <div className="mb-3">
              <EmojiPicker onEmojiClick={e => {
                const ta = textareaRef.current;
                if (!ta) { setContent(prev => prev + e.emoji); return; }
                const s = ta.selectionStart, en = ta.selectionEnd;
                setContent(prev => prev.slice(0, s) + e.emoji + prev.slice(en));
                setTimeout(() => { ta.selectionStart = ta.selectionEnd = s + e.emoji.length; ta.focus(); }, 0);
              }} width="100%" height={300} />
            </div>
          )}
          {/* AI Writing Assistant */}
          <AIWritingAssistant text={content} lang={postLang === 'auto' ? undefined : postLang} onApply={(text) => { setContent(text); autoResize(); }} />

          {/* Language dropdown */}
          {showLangMenu && (
            <div className="mb-2 border border-gray-200 dark:border-gray-700 rounded-2xl bg-white dark:bg-gray-900 shadow-lg max-h-52 overflow-y-auto">
              <p className="text-xs font-semibold text-gray-400 px-3 pt-2 pb-1 sticky top-0 bg-white dark:bg-gray-900">Posting language</p>
              {POST_LANGUAGES.map(l => (
                <button key={l.code} onClick={() => { setPostLang(l.code); setShowLangMenu(false); }}
                  className={`w-full text-left px-3 py-1.5 text-sm transition-colors ${postLang === l.code ? 'text-brand bg-brand/5 font-medium' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
                  {l.label}
                </button>
              ))}
            </div>
          )}

          {/* Toolbar */}
          <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-1 -ml-1 flex-wrap">

              {/* Image */}
              <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFileChange} />
              <button onClick={() => fileInputRef.current?.click()}
                disabled={mediaFiles.length >= 4 || showPoll || !!videoFile}
                title="Add image"
                className="p-2 text-brand hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-full transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                <Image size={18} />
              </button>

              {/* Video */}
              <input ref={videoInputRef} type="file" accept="video/mp4,video/quicktime,video/webm" className="hidden" onChange={handleVideoSelect} />
              {canUploadVideo ? (
                <button onClick={() => videoInputRef.current?.click()}
                  disabled={!!videoFile || mediaFiles.length > 0 || showPoll}
                  title="Add short video (max 30s) — Plus+"
                  className={`p-2 rounded-full transition-colors ${videoFile ? 'text-brand bg-blue-50 dark:bg-blue-900/20' : 'text-brand hover:bg-blue-50 dark:hover:bg-blue-900/20'} disabled:opacity-40 disabled:cursor-not-allowed`}>
                  <Video size={18} />
                </button>
              ) : (
                <button onClick={() => window.location.href = '/premium'}
                  title="Short video requires Plus or higher — tap to upgrade"
                  className="p-2 rounded-full text-gray-300 dark:text-gray-600 hover:text-amber-500 transition-colors">
                  <Video size={18} />
                </button>
              )}

              {/* Emoji */}
              <button onClick={() => setShowEmoji(s => !s)} title="Add emoji"
                className={`p-2 rounded-full transition-colors ${showEmoji ? 'bg-blue-50 dark:bg-blue-900/20 text-brand' : 'text-brand hover:bg-blue-50 dark:hover:bg-blue-900/20'}`}>
                <Smile size={18} />
              </button>

              {dictation.supported && (
                <button type="button" onClick={dictation.listening ? dictation.stop : dictation.start}
                  title={dictation.listening ? 'Stop dictation' : 'Dictate with your voice (uses your browser\'s speech service)'}
                  aria-label={dictation.listening ? 'Stop dictation' : 'Start dictation'} aria-pressed={dictation.listening}
                  className={`p-2 rounded-full transition-colors ${dictation.listening ? 'bg-red-50 dark:bg-red-900/20 text-red-600 animate-pulse' : 'text-brand hover:bg-blue-50 dark:hover:bg-blue-900/20'}`}>
                  {dictation.listening ? <Square size={18} /> : <Mic size={18} />}
                </button>
              )}

              {!replyToId && <PostAs value={postAs} onChange={setPostAs} />}

              {/* Poll */}
              <button onClick={() => { setShowPoll(s => !s); setMediaFiles([]); setMediaPreviews([]); }}
                disabled={mediaFiles.length > 0 || !!videoFile || more.length > 0}
                title="Create poll"
                className={`p-2 rounded-full transition-colors ${showPoll ? 'bg-blue-50 dark:bg-blue-900/20 text-brand' : 'text-brand hover:bg-blue-50 dark:hover:bg-blue-900/20'} disabled:opacity-40`}>
                <BarChart2 size={18} />
              </button>

              {/* Thread */}
              {!replyToId && (
                <button onClick={() => setMore((p) => (p.length < 24 ? [...p, ''] : p))} disabled={!!scheduleAt || showPoll || more.length >= 24}
                  title="Add another post to make a thread" aria-label="Add another post to make a thread"
                  className={`p-2 rounded-full transition-colors ${more.length ? 'bg-blue-50 dark:bg-blue-900/20 text-brand' : 'text-brand hover:bg-blue-50 dark:hover:bg-blue-900/20'} disabled:opacity-40 disabled:cursor-not-allowed`}>
                  <ListPlus size={18} />
                </button>
              )}

              {/* Schedule */}
              {!replyToId && (
                <button onClick={() => setShowSchedule((s) => !s)} title={more.length ? 'Threads cannot be scheduled yet' : 'Schedule post'} aria-expanded={showSchedule} disabled={more.length > 0}
                  className={`p-2 rounded-full transition-colors ${scheduleAt || showSchedule ? 'bg-blue-50 dark:bg-blue-900/20 text-brand' : 'text-brand hover:bg-blue-50 dark:hover:bg-blue-900/20'}`}>
                  <Calendar size={18} />
                </button>
              )}

              {/* Language */}
              <button onClick={() => setShowLangMenu(s => !s)} title="Posting language"
                className={`px-2 py-1 rounded-full text-xs font-medium border transition-colors ${showLangMenu ? 'border-brand text-brand bg-blue-50 dark:bg-blue-900/20' : 'border-gray-200 dark:border-gray-700 text-gray-500 hover:border-brand hover:text-brand'}`}>
                {postLang === 'auto' ? 'Auto' : selectedLangLabel}
              </button>

            </div>

            <div className="flex items-center gap-3">
              {content.length > 0 && (
                <div className="flex items-center gap-2">
                  <svg width="20" height="20" viewBox="0 0 20 20">
                    <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="2" className="text-gray-200 dark:text-gray-700" />
                    <circle cx="10" cy="10" r="8" fill="none"
                      stroke={remain < 20 ? (remain < 0 ? '#ef4444' : '#f59e0b') : '#1d9bf0'}
                      strokeWidth="2" strokeDasharray={`${2 * Math.PI * 8}`}
                      strokeDashoffset={`${2 * Math.PI * 8 * (1 - pct / 100)}`}
                      strokeLinecap="round" transform="rotate(-90 10 10)" />
                  </svg>
                  {remain <= 20 && <span className={`text-sm ${remain < 0 ? 'text-red-500' : 'text-gray-500'}`}>{remain}</span>}
                </div>
              )}
              <button onClick={handleSubmit} disabled={!canPost}
                className="bg-brand hover:bg-brand-dark disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold px-4 py-1.5 rounded-full text-sm transition-colors">
                {submitting ? submitting : replyToId ? 'Reply' : scheduleAt ? 'Schedule' : more.length ? `Post thread (${more.length + 1})` : 'Post'}
              </button>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
