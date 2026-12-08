import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AiConversation, AiMessage, AiUsage,
  deleteConversation, getConversation, getUsage, listConversations,
  renameConversation, sendFeedback, streamChat,
} from '../services/nexusAi.service';

const SUGGESTIONS: { icon: string; title: string; prompt: string }[] = [
  { icon: '📈', title: 'Trending today', prompt: 'What is trending on Nexus today?' },
  { icon: '🚀', title: 'Startup talk', prompt: 'What are people saying about startups on Nexus this week?' },
  { icon: '⚖️', title: 'Open debates', prompt: 'Show open debates on Nexus and their vote counts' },
  { icon: '✍️', title: 'Write a post', prompt: 'Help me write a short post about my city' },
];
const MAX_CHARS = 4000;

export default function NexusAI() {
  const [convs, setConvs] = useState<AiConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState('');
  const [webOn, setWebOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [statusText, setStatusText] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(async () => {
    try { setConvs(await listConversations()); } catch { /* ignore */ }
    try { setUsage(await getUsage()); } catch { /* ignore */ }
  }, []);

  useEffect(() => { refresh(); return () => abortRef.current?.abort(); }, [refresh]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages]);
  // Composer grows with its text, up to a cap, then scrolls.
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const t = taRef.current; if (!t) return;
    t.style.height = 'auto';
    t.style.height = Math.min(t.scrollHeight, 280) + 'px';
  }, [input]);

  const open = async (id: string) => {
    if (busy) return;
    setError(''); setMenuOpen(false);
    try {
      const c = await getConversation(id);
      setActiveId(c.id); setMessages(c.messages);
    } catch { setError('Could not open that conversation.'); }
  };

  const newChat = () => {
    if (busy) return;
    setActiveId(null); setMessages([]); setError(''); setMenuOpen(false);
  };

  const send = async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    setInput(''); setError(''); setStatusText(''); setBusy(true);
    const ac = new AbortController();
    abortRef.current = ac;
    const tempUser: AiMessage = { id: 'u-' + Date.now(), role: 'user', content: message };
    const tempAi: AiMessage = { id: 'a-' + Date.now(), role: 'assistant', content: '' };
    setMessages((m) => [...m, tempUser, tempAi]);
    let convId = activeId;
    await streamChat(message, activeId, {
      onMeta: (id) => { convId = id; setActiveId(id); },
      onStatus: (s) => setStatusText(s),
      onToken: (t) => { setStatusText(''); setMessages((m) => m.map((x) => (x.id === tempAi.id ? { ...x, content: x.content + t } : x))); },
      onDone: (d) => setMessages((m) => m.map((x) => (x.id === tempAi.id
        ? { ...x, id: d.messageId, status: d.stopped ? 'stopped' : 'complete', sources: d.sources ?? null, content: d.text ?? x.content, webNote: d.webNote }
        : x))),
      onError: (msg) => {
        setError(msg);
        setMessages((m) => m.filter((x) => !(x.id === tempAi.id && x.content === '')));
      },
    }, ac.signal, webOn);
    setBusy(false);
    setStatusText('');
    abortRef.current = null;
    if (convId) refresh();
  };

  const stop = () => abortRef.current?.abort();

  const copy = (t: string) => { try { navigator.clipboard.writeText(t); } catch { /* ignore */ } };

  const vote = async (m: AiMessage, type: 'up' | 'down') => {
    if (m.id.startsWith('a-')) return;
    setMessages((all) => all.map((x) => (x.id === m.id ? { ...x, feedback_type: type } : x)));
    try { await sendFeedback(m.id, type); } catch { /* ignore */ }
  };

  const remove = async (id: string) => {
    if (busy || !window.confirm('Delete this conversation and its messages?')) return;
    try {
      await deleteConversation(id);
      if (activeId === id) newChat();
      refresh();
    } catch { setError('Could not delete.'); }
  };

  const saveTitle = async (id: string) => {
    const t = editTitle.trim();
    setEditing(null);
    if (!t) return;
    try { await renameConversation(id, t); refresh(); } catch { setError('Could not rename.'); }
  };

  const left = usage ? Math.max(0, usage.dailyLimit - usage.usedToday) : null;

  const composer = (
    <form className="nxai-composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <textarea
        ref={taRef} value={input} rows={3} maxLength={MAX_CHARS} placeholder="Ask anything, or describe what you want to write…"
        aria-label="Message Nexus AI"
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
      />
      <div className="nxai-bar">
        <div className="nxai-bar-left">
          {usage?.web?.enabled && (
            <button type="button" className={'nxai-chip' + (webOn ? ' on' : '')} aria-pressed={webOn} disabled={busy || usage.web.remaining <= 0}
              onClick={() => setWebOn((v) => !v)}
              title={usage.web.remaining <= 0 ? 'No web searches left today' : `Search the web for this message (${usage.web.remaining} left today)`}>
              🌐 Search the web{webOn ? ' · on' : ''}
            </button>
          )}
          <span className="nxai-hint">Enter to send · Shift+Enter for a new line</span>
        </div>
        <div className="nxai-bar-right">
          {input.length > MAX_CHARS * 0.8 && <span className="nxai-count">{input.length}/{MAX_CHARS}</span>}
          {busy
            ? <button type="button" className="nxai-send stop" onClick={stop}>■ Stop</button>
            : <button type="submit" className="nxai-send" disabled={!input.trim()}>Send ↑</button>}
        </div>
      </div>
    </form>
  );

  return (
    <div className="nxai">
      <style>{CSS}</style>
      {menuOpen && <div className="nxai-scrim" onClick={() => setMenuOpen(false)} />}
      <aside className={'nxai-side' + (menuOpen ? ' open' : '')}>
        <button className="nxai-new" onClick={() => { newChat(); setMenuOpen(false); }}>＋ New chat</button>
        <p className="nxai-side-label">Recent</p>
        <div className="nxai-list">
          {convs.length === 0 && <p className="nxai-muted nxai-pad">No conversations yet.</p>}
          {convs.map((c) => (
            <div key={c.id} className={'nxai-item' + (c.id === activeId ? ' active' : '')}>
              {editing === c.id ? (
                <input
                  autoFocus value={editTitle} maxLength={120}
                  onChange={(e) => setEditTitle(e.target.value)}
                  onBlur={() => saveTitle(c.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter') saveTitle(c.id); if (e.key === 'Escape') setEditing(null); }}
                />
              ) : (
                <>
                  <button className="nxai-title" onClick={() => { open(c.id); setMenuOpen(false); }} title={c.title}>{c.title}</button>
                  <button className="nxai-icon" aria-label="Rename" title="Rename" onClick={() => { setEditing(c.id); setEditTitle(c.title); }}>✎</button>
                  <button className="nxai-icon" aria-label="Delete" title="Delete" onClick={() => remove(c.id)}>✕</button>
                </>
              )}
            </div>
          ))}
        </div>
        {left !== null && usage && (
          <div className="nxai-quota">
            <div className="nxai-quota-row"><span>Messages today</span><span>{left} / {usage.dailyLimit}</span></div>
            <div className="nxai-meter"><span style={{ width: `${usage.dailyLimit ? (left / usage.dailyLimit) * 100 : 0}%` }} /></div>
            {usage.web?.enabled && <div className="nxai-quota-row"><span>Web searches</span><span>{usage.web.remaining} / {usage.web.limit}</span></div>}
          </div>
        )}
      </aside>

      <main className="nxai-main">
        <header className="nxai-head">
          <button className="nxai-burger" onClick={() => setMenuOpen((v) => !v)} aria-label="Conversations">☰</button>
          <span className="nxai-logo" aria-hidden="true">✦</span>
          <h1>Nexus AI</h1>
          {messages.length > 0 && <button className="nxai-head-new" onClick={newChat}>＋ New chat</button>}
        </header>

        {messages.length === 0 ? (
          <div className="nxai-welcome">
            <span className="nxai-logo big" aria-hidden="true">✦</span>
            <h2>How can I help you today?</h2>
            <p className="nxai-muted">Ask questions, get writing help, or explore what people are saying on Nexus — in your language.</p>
            {error && <div className="nxai-error" role="alert">{error}</div>}
            {composer}
            <div className="nxai-sugg">
              {SUGGESTIONS.map((s) => (
                <button key={s.title} onClick={() => send(s.prompt)}>
                  <span className="nxai-sugg-icon">{s.icon}</span>
                  <span><b>{s.title}</b><small>{s.prompt}</small></span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="nxai-scroll">
              {messages.map((m) => (
                <div key={m.id} className={'nxai-msg ' + m.role}>
                  {m.role === 'assistant' && <span className="nxai-avatar" aria-hidden="true">✦</span>}
                  <div className="nxai-body">
                    <div className="nxai-bubble">{m.content || (busy ? <span className="nxai-typing">{statusText || 'Thinking'}<i /><i /><i /></span> : '')}</div>
                    {m.role === 'assistant' && m.sources && m.sources.some((s) => s.type !== 'web') && (
                      <div className="nxai-sources">
                        <span className="nxai-src-label">Sources from Nexus</span>
                        {m.sources.filter((s) => s.type !== 'web').map((s) => (
                          <Link key={s.ref} to={s.url}><b>{s.ref}</b>{s.title}</Link>
                        ))}
                      </div>
                    )}
                    {m.role === 'assistant' && m.sources && m.sources.some((s) => s.type === 'web') && (
                      <div className="nxai-sources">
                        <span className="nxai-src-label">Sources from the web</span>
                        {m.sources.filter((s) => s.type === 'web').map((s) => (
                          <a key={s.ref} href={s.url} target="_blank" rel="noopener noreferrer nofollow"><b>{s.ref}</b>{s.title}</a>
                        ))}
                      </div>
                    )}
                    {m.role === 'assistant' && m.webNote && <p className="nxai-muted nxai-webnote">{m.webNote}</p>}
                    {m.role === 'assistant' && m.content && !m.id.startsWith('a-') && (
                      <div className="nxai-actions">
                        <button onClick={() => copy(m.content)}>Copy</button>
                        <button className={m.feedback_type === 'up' ? 'on' : ''} onClick={() => vote(m, 'up')} aria-label="Helpful">👍</button>
                        <button className={m.feedback_type === 'down' ? 'on' : ''} onClick={() => vote(m, 'down')} aria-label="Not helpful">👎</button>
                        {m.status === 'stopped' && <span className="nxai-muted">stopped</span>}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={endRef} />
            </div>
            <div className="nxai-dock">
              {error && <div className="nxai-error" role="alert">{error}</div>}
              {composer}
              <p className="nxai-note">
                {webOn ? 'Web is on: your question is also sent to a web search. ' : ''}AI can make mistakes. Check important information.
              </p>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

const CSS = `
.nxai{--bg:#ffffff;--panel:#f7f8fa;--card:#ffffff;--line:#e5e7eb;--text:#111827;--muted:#6b7280;--soft:#f1f3f6;--brand:#1d9bf0;--brand2:#7c3aed;--user:#1d9bf0;--userText:#fff}
.dark .nxai{--bg:#000000;--panel:#0b0d12;--card:#12151c;--line:#232733;--text:#e8eaed;--muted:#9aa0a6;--soft:#171b24;--user:#1d4ed8}
.nxai{display:flex;height:100vh;min-height:520px;background:var(--bg);color:var(--text);position:relative}
@media (max-width:767px){.nxai{height:calc(100dvh - 57px - 64px);min-height:0}}
.nxai-side{width:248px;flex-shrink:0;border-right:1px solid var(--line);padding:14px 12px;display:flex;flex-direction:column;gap:6px;background:var(--panel)}
.nxai-new{display:flex;align-items:center;justify-content:center;gap:6px;background:linear-gradient(135deg,var(--brand),var(--brand2));color:#fff;border:0;border-radius:12px;padding:11px;font-weight:600;font-size:15px;cursor:pointer;box-shadow:0 4px 14px rgba(29,155,240,.25)}
.nxai-new:hover{filter:brightness(1.07)}
.nxai-side-label{margin:12px 8px 2px;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.nxai-list{flex:1;overflow:auto;display:flex;flex-direction:column;gap:2px}
.nxai-item{display:flex;align-items:center;border-radius:10px}
.nxai-item .nxai-icon{opacity:0}
.nxai-item:hover .nxai-icon,.nxai-item.active .nxai-icon,.nxai-icon:focus-visible{opacity:1}
.nxai-item.active,.nxai-item:hover{background:var(--soft)}
.nxai-item.active .nxai-title{font-weight:600}
.nxai-item input{flex:1;background:var(--card);color:inherit;border:1px solid var(--brand);border-radius:8px;padding:7px}
.nxai-title{flex:1;min-width:0;text-align:left;background:none;border:0;color:inherit;padding:9px 10px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px}
.nxai-icon{background:none;border:0;color:var(--muted);cursor:pointer;padding:4px 7px;border-radius:6px;font-size:13px}
.nxai-icon:hover{color:var(--text);background:var(--line)}
.nxai-muted{color:var(--muted);font-size:14px}
.nxai-pad{padding:8px 10px;margin:0}
.nxai-quota{border-top:1px solid var(--line);padding:12px 6px 2px;display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--muted)}
.nxai-quota-row{display:flex;justify-content:space-between}
.nxai-meter{height:5px;border-radius:9px;background:var(--line);overflow:hidden}
.nxai-meter span{display:block;height:100%;background:linear-gradient(90deg,var(--brand),var(--brand2))}
.nxai-main{flex:1;display:flex;flex-direction:column;min-width:0}
.nxai-head{display:flex;align-items:center;gap:10px;padding:14px 24px;border-bottom:1px solid var(--line)}
.nxai-head h1{font-size:18px;font-weight:700;margin:0}
.nxai-head-new{margin-left:auto;background:var(--soft);color:var(--text);border:1px solid var(--line);border-radius:999px;padding:6px 14px;font-size:13px;cursor:pointer}
.nxai-logo{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9px;color:#fff;background:linear-gradient(135deg,var(--brand),var(--brand2));font-size:15px;flex-shrink:0}
.nxai-logo.big{width:56px;height:56px;border-radius:18px;font-size:28px;box-shadow:0 10px 30px rgba(124,58,237,.3)}
.nxai-burger{display:none;background:none;border:0;color:inherit;font-size:20px;cursor:pointer}
.nxai-welcome{flex:1;overflow:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:32px 20px;text-align:center}
.nxai-welcome h2{font-size:30px;font-weight:700;margin:8px 0 0;letter-spacing:-.01em}
.nxai-welcome > p{margin:0 0 14px;max-width:560px}
.nxai-welcome .nxai-composer{text-align:left}
.nxai-sugg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;width:100%;max-width:880px;margin-top:8px}
.nxai-sugg button{display:flex;gap:12px;align-items:flex-start;background:var(--card);border:1px solid var(--line);color:inherit;border-radius:14px;padding:14px;cursor:pointer;text-align:left;transition:border-color .15s,transform .15s}
.nxai-sugg button:hover{border-color:var(--brand);transform:translateY(-1px)}
.nxai-sugg b{display:block;font-size:14px;margin-bottom:2px}
.nxai-sugg small{display:block;color:var(--muted);font-size:13px;line-height:1.4}
.nxai-sugg-icon{font-size:20px;line-height:1}
.nxai-scroll{flex:1;overflow:auto;padding:28px 24px 12px;display:flex;flex-direction:column;gap:22px}
.nxai-msg{display:flex;gap:12px;max-width:880px;width:100%;margin:0 auto}
.nxai-msg.user{justify-content:flex-end}
.nxai-avatar{flex-shrink:0;width:30px;height:30px;border-radius:10px;display:flex;align-items:center;justify-content:center;color:#fff;background:linear-gradient(135deg,var(--brand),var(--brand2));font-size:15px;margin-top:2px}
.nxai-body{min-width:0;flex:1;display:flex;flex-direction:column}
.nxai-msg.user .nxai-body{flex:0 1 auto;max-width:78%;align-items:flex-end}
.nxai-bubble{white-space:pre-wrap;word-break:break-word;line-height:1.65;font-size:15.5px}
.nxai-msg.user .nxai-bubble{background:var(--user);color:var(--userText);padding:11px 16px;border-radius:18px 18px 4px 18px}
.nxai-msg.assistant .nxai-bubble{padding:4px 0}
.nxai-typing{color:var(--muted);display:inline-flex;align-items:center;gap:3px}
.nxai-typing i{width:5px;height:5px;border-radius:50%;background:var(--muted);animation:nxb 1.2s infinite}
.nxai-typing i:nth-child(2){animation-delay:.15s}.nxai-typing i:nth-child(3){animation-delay:.3s}
@keyframes nxb{0%,80%,100%{opacity:.25}40%{opacity:1}}
.nxai-sources{display:flex;flex-direction:column;gap:4px;margin-top:10px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--card);font-size:13px}
.nxai-src-label{font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
.nxai-sources a{display:flex;gap:8px;align-items:center;color:var(--brand);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nxai-sources a b{flex-shrink:0;min-width:20px;height:20px;border-radius:6px;background:var(--soft);color:var(--text);font-size:11px;display:inline-flex;align-items:center;justify-content:center}
.nxai-sources a:hover{text-decoration:underline}
.nxai-webnote{margin:6px 0 0;font-size:12px}
.nxai-actions{display:flex;gap:4px;align-items:center;margin-top:6px}
.nxai-actions button{background:none;border:1px solid transparent;color:var(--muted);cursor:pointer;font-size:13px;padding:3px 8px;border-radius:8px}
.nxai-actions button:hover{border-color:var(--line);color:var(--text)}
.nxai-actions button.on{background:var(--soft);color:var(--text)}
.nxai-error{width:100%;max-width:880px;margin:0 auto 10px;padding:10px 14px;border-radius:12px;background:#fde8e8;color:#991b1b;font-size:14px;box-sizing:border-box;text-align:left}
.dark .nxai-error{background:#3b1519;color:#ffb4b4}
.nxai-dock{padding:8px 20px 14px}
.nxai-composer{width:100%;max-width:880px;margin:0 auto;box-sizing:border-box;background:var(--card);border:1px solid var(--line);border-radius:22px;padding:14px 14px 10px 18px;box-shadow:0 6px 24px rgba(0,0,0,.06);transition:border-color .15s,box-shadow .15s}
.dark .nxai-composer{box-shadow:0 6px 24px rgba(0,0,0,.45)}
.nxai-composer:focus-within{border-color:var(--brand);box-shadow:0 0 0 4px rgba(29,155,240,.15)}
.nxai-composer textarea{display:block;width:100%;box-sizing:border-box;resize:none;background:transparent;color:inherit;border:0;outline:none;font:inherit;font-size:16px;line-height:1.55;min-height:78px;max-height:280px;padding:2px 0}
.nxai-composer textarea::placeholder{color:var(--muted)}
.nxai-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:8px}
.nxai-bar-left,.nxai-bar-right{display:flex;align-items:center;gap:10px;min-width:0}
.nxai-hint{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nxai-count{font-size:12px;color:var(--muted)}
.nxai-chip{background:var(--soft);color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:6px 12px;font-size:13px;cursor:pointer;white-space:nowrap}
.nxai-chip:hover{color:var(--text)}
.nxai-chip.on{color:#fff;background:var(--brand);border-color:var(--brand)}
.nxai-chip:disabled{opacity:.5;cursor:not-allowed}
.nxai-send{background:var(--brand);color:#fff;border:0;border-radius:999px;padding:9px 18px;font-weight:600;font-size:14px;cursor:pointer;white-space:nowrap}
.nxai-send:hover{filter:brightness(1.08)}
.nxai-send:disabled{opacity:.4;cursor:default;filter:none}
.nxai-send.stop{background:#dc2626}
.nxai-note{text-align:center;color:var(--muted);font-size:12px;margin:8px 0 0}
.nxai-scrim{display:none}
@media (max-width:1100px){.nxai-hint{display:none}}
@media (max-width:860px){
  .nxai-side{position:absolute;z-index:30;top:0;bottom:0;left:0;transform:translateX(-100%);transition:transform .2s;box-shadow:0 0 40px rgba(0,0,0,.3)}
  .nxai-side.open{transform:none}
  .nxai-scrim{display:block;position:absolute;inset:0;z-index:20;background:rgba(0,0,0,.4)}
  .nxai-burger{display:block}
  .nxai-head{padding:12px 14px}
  .nxai-scroll{padding:18px 14px 8px}
  .nxai-dock{padding:6px 10px 10px}
  .nxai-welcome{padding:20px 14px;justify-content:flex-start}
  .nxai-welcome h2{font-size:23px}
  .nxai-sugg{grid-template-columns:1fr}
  .nxai-msg.user .nxai-body{max-width:88%}
}
`;
