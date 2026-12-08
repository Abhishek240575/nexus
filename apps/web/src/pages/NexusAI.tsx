import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AiConversation, AiMessage, AiUsage,
  deleteConversation, getConversation, getUsage, listConversations,
  renameConversation, sendFeedback, streamChat,
} from '../services/nexusAi.service';

const SUGGESTIONS = [
  'What is trending on Nexus today?',
  'What are people saying about startups on Nexus this week?',
  'Show open debates on Nexus and their vote counts',
  'Help me write a short post about my city',
];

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

  return (
    <div className="nxai">
      <style>{CSS}</style>
      <aside className={'nxai-side' + (menuOpen ? ' open' : '')}>
        <button className="nxai-new" onClick={newChat}>+ New conversation</button>
        <div className="nxai-list">
          {convs.length === 0 && <p className="nxai-muted">No conversations yet.</p>}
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
                  <button className="nxai-title" onClick={() => open(c.id)} title={c.title}>{c.title}</button>
                  <button className="nxai-icon" aria-label="Rename" onClick={() => { setEditing(c.id); setEditTitle(c.title); }}>✎</button>
                  <button className="nxai-icon" aria-label="Delete" onClick={() => remove(c.id)}>🗑</button>
                </>
              )}
            </div>
          ))}
        </div>
        {left !== null && <p className="nxai-muted nxai-usage">{left} of {usage!.dailyLimit} messages left today</p>}
      </aside>

      <main className="nxai-main">
        <header className="nxai-head">
          <button className="nxai-burger" onClick={() => setMenuOpen((v) => !v)} aria-label="Conversations">☰</button>
          <h1>Nexus AI</h1>
        </header>

        <div className="nxai-scroll">
          {messages.length === 0 ? (
            <div className="nxai-empty">
              <h2>Ask Nexus AI anything</h2>
              <p className="nxai-muted">Questions, writing help, ideas and learning, in your language.</p>
              <div className="nxai-sugg">
                {SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={'nxai-msg ' + m.role}>
                <div className="nxai-bubble">{m.content || (busy ? (statusText || '…') : '')}</div>
                {m.role === 'assistant' && m.sources && m.sources.some((s) => s.type !== 'web') && (
                  <div className="nxai-sources">
                    <span className="nxai-muted">Sources from Nexus</span>
                    {m.sources.filter((s) => s.type !== 'web').map((s) => (
                      <Link key={s.ref} to={s.url}>[{s.ref}] {s.title}</Link>
                    ))}
                  </div>
                )}
                {m.role === 'assistant' && m.sources && m.sources.some((s) => s.type === 'web') && (
                  <div className="nxai-sources">
                    <span className="nxai-muted">Sources from the web</span>
                    {m.sources.filter((s) => s.type === 'web').map((s) => (
                      <a key={s.ref} href={s.url} target="_blank" rel="noopener noreferrer nofollow">[{s.ref}] {s.title}</a>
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
            ))
          )}
          <div ref={endRef} />
        </div>

        {error && <div className="nxai-error" role="alert">{error}</div>}

        <form className="nxai-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <textarea
            value={input} rows={1} maxLength={4000} placeholder="Message Nexus AI"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
          />
          {usage?.web?.enabled && (
            <button type="button" className={'nxai-web' + (webOn ? ' on' : '')} aria-pressed={webOn} disabled={busy || usage.web.remaining <= 0}
              onClick={() => setWebOn((v) => !v)}
              title={usage.web.remaining <= 0 ? 'No web searches left today' : `Search the web for this message (${usage.web.remaining} left today)`}>
              🌐 Web{webOn ? ' on' : ''}
            </button>
          )}
          {busy
            ? <button type="button" className="stop" onClick={stop}>Stop</button>
            : <button type="submit" disabled={!input.trim()}>Send</button>}
        </form>
        <p className="nxai-note">
          {usage?.web?.enabled
            ? (webOn ? 'Web on: your question is sent to a web search to find sources. ' : 'AI can search public Nexus posts. Turn on Web to also search the internet. ')
            : 'AI can search public Nexus posts but has no web access. '}
          AI can make mistakes.
        </p>
      </main>
    </div>
  );
}

const CSS = `
.nxai{display:flex;height:calc(100vh - 64px);min-height:480px;background:#0f1115;color:#e8eaed;font-family:inherit}
.nxai-side{width:260px;flex-shrink:0;border-right:1px solid #232733;padding:12px;display:flex;flex-direction:column;gap:8px;background:#12151b}
.nxai-new{background:#2563eb;color:#fff;border:0;border-radius:10px;padding:10px;font-weight:600;cursor:pointer}
.nxai-list{flex:1;overflow:auto;display:flex;flex-direction:column;gap:2px}
.nxai-item{display:flex;align-items:center;border-radius:8px}
.nxai-item.active,.nxai-item:hover{background:#1c2130}
.nxai-item input{flex:1;background:#0f1115;color:inherit;border:1px solid #2563eb;border-radius:6px;padding:6px}
.nxai-title{flex:1;text-align:left;background:none;border:0;color:inherit;padding:8px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nxai-icon{background:none;border:0;color:#9aa0a6;cursor:pointer;padding:4px 6px}
.nxai-muted{color:#9aa0a6;font-size:13px}
.nxai-usage{margin:0;text-align:center}
.nxai-main{flex:1;display:flex;flex-direction:column;min-width:0}
.nxai-head{display:flex;align-items:center;gap:8px;padding:10px 16px;border-bottom:1px solid #232733}
.nxai-head h1{font-size:18px;margin:0}
.nxai-burger{display:none;background:none;border:0;color:inherit;font-size:20px}
.nxai-scroll{flex:1;overflow:auto;padding:16px;display:flex;flex-direction:column;gap:14px}
.nxai-empty{margin:auto;text-align:center;max-width:560px}
.nxai-sugg{display:grid;gap:8px;margin-top:16px}
.nxai-sugg button{background:#171b24;border:1px solid #232733;color:inherit;border-radius:10px;padding:10px;cursor:pointer;text-align:left}
.nxai-sugg button:hover{border-color:#2563eb}
.nxai-msg{display:flex;flex-direction:column;max-width:760px;width:100%;margin:0 auto}
.nxai-msg.user{align-items:flex-end}
.nxai-bubble{white-space:pre-wrap;word-break:break-word;line-height:1.55;padding:10px 14px;border-radius:14px;background:#171b24}
.nxai-msg.user .nxai-bubble{background:#1d3a8a}
.nxai-sources{display:flex;flex-direction:column;gap:2px;margin-top:6px;font-size:13px}
.nxai-sources a{color:#7aa7ff;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nxai-sources a:hover{text-decoration:underline}
.nxai-webnote{margin:4px 0 0;font-size:12px}
.nxai-web{background:transparent;color:#9aa4b2;border:1px solid #2b3140;border-radius:10px;padding:0 12px;cursor:pointer;white-space:nowrap}
.nxai-web.on{color:#fff;background:#2563eb;border-color:#2563eb}
.nxai-web:disabled{opacity:.5;cursor:not-allowed}
.nxai-actions{display:flex;gap:6px;align-items:center;margin-top:4px}
.nxai-actions button{background:none;border:0;color:#9aa0a6;cursor:pointer;font-size:13px;padding:2px 6px;border-radius:6px}
.nxai-actions button.on{background:#1c2130;color:#fff}
.nxai-error{margin:0 16px 8px;padding:10px 12px;border-radius:10px;background:#3b1519;color:#ffb4b4;font-size:14px}
.nxai-input{display:flex;gap:8px;padding:0 16px;max-width:792px;width:100%;margin:0 auto;box-sizing:border-box}
.nxai-input textarea{flex:1;resize:none;background:#171b24;color:inherit;border:1px solid #232733;border-radius:12px;padding:12px;font:inherit;max-height:160px}
.nxai-input button{background:#2563eb;color:#fff;border:0;border-radius:12px;padding:0 18px;font-weight:600;cursor:pointer}
.nxai-input button:disabled{opacity:.5;cursor:default}
.nxai-input button.stop{background:#8a1c1c}
.nxai-note{text-align:center;color:#6b7280;font-size:12px;margin:8px 0 10px}
@media (max-width:760px){
 .nxai-side{position:absolute;z-index:5;height:calc(100vh - 64px);transform:translateX(-100%);transition:transform .2s}
 .nxai-side.open{transform:none}
 .nxai-burger{display:inline-block}
}
`;
