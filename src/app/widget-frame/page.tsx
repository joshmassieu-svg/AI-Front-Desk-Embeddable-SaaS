'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import { WebsiteConfig } from '@/lib/types';

interface Message {
  id: string;
  sender: 'user' | 'agent';
  text: string;
  sources?: { title: string; url?: string }[];
}

// PAIN POINT: previously there was no durable visitor identity at all —
// every visitor fell back to a shared 'vis_anon' id server-side, which
// caused different visitors' conversations to collide (see chat/stream
// route). Widget origin is the platform's own domain (this page), which
// stays constant across every page of the client's site, so localStorage
// here persists correctly for a returning visitor on that site.
function getOrCreateVisitorId(siteId: string): string {
  const key = `aiwidget_visitor_${siteId}`;
  try {
    const existing = window.localStorage.getItem(key);
    if (existing) {
      console.log('[Widget] visitorId loaded from localStorage:', existing);
      return existing;
    }
    const fresh =
      'vis_' +
      (window.crypto?.randomUUID?.() ||
        `${Date.now()}_${Math.random().toString(36).slice(2)}`);
    window.localStorage.setItem(key, fresh);
    console.log('[Widget] visitorId generated and stored:', fresh);
    return fresh;
  } catch (err) {
    // PAIN POINT: localStorage can throw (private browsing, storage
    // disabled, quota exceeded). Fall back to an in-memory id rather than
    // crashing the widget — visitor just won't persist across reloads.
    console.warn('[Widget] localStorage unavailable, using session-only visitorId:', err);
    return 'vis_' + Date.now() + '_' + Math.random().toString(36).slice(2);
  }
}

function getStoredConversationId(siteId: string): string | null {
  try {
    return window.localStorage.getItem(`aiwidget_conversation_${siteId}`);
  } catch {
    return null;
  }
}

function storeConversationId(siteId: string, conversationId: string) {
  try {
    window.localStorage.setItem(`aiwidget_conversation_${siteId}`, conversationId);
  } catch (err) {
    console.warn('[Widget] failed to persist conversationId:', err);
  }
}

function WidgetFrameContent() {
  const searchParams = useSearchParams();
  const siteId = searchParams.get('siteId') || searchParams.get('websiteId') || 'site_default';

  const [config, setConfig] = useState<WebsiteConfig | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [configLoading, setConfigLoading] = useState(true);
  const [inputQuery, setInputQuery] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const initialHandledRef = useRef(false);
  // Both ids are seeded from localStorage on mount (see useEffect below) so
  // a page refresh mid-conversation still resolves to the same visitor and
  // the same conversation thread instead of starting/joining a new one.
  const visitorIdRef = useRef<string>('');
  const conversationIdRef = useRef<string | null>(null);
  // Mirrors `isTyping` state so the message-listener effect below (which
  // only resubscribes when `searchParams` changes, i.e. effectively once)
  // always reads the current value instead of a stale closure from mount.
  const isTypingRef = useRef(false);
  useEffect(() => {
    isTypingRef.current = isTyping;
  }, [isTyping]);

  // BUG-15: identity seeding moved into the combined effect below (with initialQuery)
  // so visitorId is guaranteed set before any query fires.

  // Fetch dynamic website configuration. A 503 means the server told us
  // this is a transient failure (e.g. cold-start), worth one quick retry
  // before we fall back to generic defaults — a 404 means the site truly
  // wasn't found and we shouldn't waste time retrying that.
  useEffect(() => {
    if (!siteId) return;

    function applyFallback() {
      setMessages([
        {
          id: 'init_welcome_default',
          sender: 'agent',
          text: `👋 Welcome! How can I assist you today?`,
        },
      ]);
      setConfigLoading(false);
    }

    function fetchConfig(isRetry: boolean) {
      fetch(`/api/v1/widget/config?siteId=${encodeURIComponent(siteId)}`)
        .then(async (res) => {
          if (res.status === 503 && !isRetry) {
            console.warn('[Widget Frame] Config temporarily unavailable, retrying once...');
            await new Promise((r) => setTimeout(r, 800));
            return fetchConfig(true);
          }
          const data = await res.json();
          if (res.ok && data && !data.error) {
            setConfig(data);
            setMessages([
              {
                id: 'init_welcome',
                sender: 'agent',
                text: data.welcomeMessage || `👋 Welcome! How can I assist you today?`,
              },
            ]);
            setConfigLoading(false);
          } else {
            if (!res.ok) console.warn(`[Widget Frame] Config fetch returned ${res.status}`);
            applyFallback();
          }
        })
        .catch((err) => {
          console.error('Error loading widget config:', err);
          applyFallback();
        });
    }

    fetchConfig(false);
  }, [siteId]);

  const suggestions = config?.suggestedQuestions && config.suggestedQuestions.length > 0
    ? config.suggestedQuestions
    : ['What features do you offer?', 'Pricing & Plans', 'How to contact support?'];

  const botName = config?.botName || 'AI Assistant';
  const siteName = config?.name || 'AI Assistant Platform';
  const primaryColor = config?.primaryColor || '#536df4';

  const handleClose = () => {
    // The widget-frame (platform iframe) sends to the parent page (client site).
    // embed.js validates event.origin === apiOrigin (platform origin) — which is
    // correct. We use '*' as the target because the iframe cannot reliably know
    // the parent page's origin at runtime (cross-origin restriction).
    window.parent.postMessage({ type: 'ai-widget-close' }, '*');
  };

  // BUG-12: max message length to protect Gemini token budget
  const MAX_MESSAGE_LENGTH = 1000;

  const handleSend = async (textToSend?: string) => {
    const rawQuery = textToSend || inputQuery;
    const query = rawQuery.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!query || isTypingRef.current) return;

    // BUG-08 fixed: use crypto.randomUUID() so IDs are always unique
    const userMsg: Message = { id: crypto.randomUUID(), sender: 'user', text: query };
    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInputQuery('');

    setIsTyping(true);

    // Placeholder agent bubble created up front so a mid-stream failure
    // updates this bubble instead of appending a second confusing one.
    const agentMsgId = crypto.randomUUID();
    setMessages((prev) => [...prev, { id: agentMsgId, sender: 'agent', text: '' }]);

    let aiText = '';
    let aiSources: { title: string; url?: string }[] = [];
    let streamStarted = false;

    try {
      const response = await fetch('/api/v1/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          websiteId: siteId,
          visitorId: visitorIdRef.current,
          message: query,
          conversationId: conversationIdRef.current,
          // BUG-19 fixed: send the parent page URL for context
          currentUrl: (() => { try { return window.parent.location.href; } catch { return window.location.href; } })()
        }),
      });

      if (!response.ok || !response.body) {
        console.error('[Widget] chat/stream returned non-ok response:', response.status);
        throw new Error('Failed to stream response');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      // BUG-07 fixed: buffer incomplete SSE frames across read() calls
      let sseBuffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        streamStarted = true;

        sseBuffer += decoder.decode(value, { stream: true });
        const frames = sseBuffer.split('\n\n');
        // Keep the last (potentially incomplete) frame in the buffer
        sseBuffer = frames.pop() ?? '';

        for (const frame of frames) {
          const line = frame.trim();
          if (!line.startsWith('data: ')) continue;

          // BUG-16 fixed: handle the [DONE] sentinel before JSON.parse
          if (line === 'data: [DONE]') {
            console.log('[Widget] stream complete signal received');
            continue;
          }

          try {
            const payload = JSON.parse(line.slice(6));
            if (payload.conversationId && payload.conversationId !== conversationIdRef.current) {
              conversationIdRef.current = payload.conversationId;
              storeConversationId(siteId, payload.conversationId);
              console.log('[Widget] conversationId persisted:', payload.conversationId);
            }
            if (payload.sources && Array.isArray(payload.sources) && payload.sources.length > 0) {
              aiSources = payload.sources;
            }
            if (payload.chunk) {
              aiText += payload.chunk;
              setMessages((prev) =>
                prev.map((msg) => (msg.id === agentMsgId ? { ...msg, text: aiText } : msg))
              );
            }
            if (payload.error) {
              throw new Error(payload.error);
            }
          } catch (e) {
            console.warn('[Widget] SSE frame parse error:', e);
          }
        }
      }

      if (aiSources.length > 0) {
        setMessages((prev) =>
          prev.map((msg) => (msg.id === agentMsgId ? { ...msg, sources: aiSources } : msg))
        );
      }

      if (!aiText) {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === agentMsgId
              ? { ...msg, text: `Thank you for your question! How else can I assist you with ${siteName}?` }
              : msg
          )
        );
      }
    } catch (err) {
      console.error('Chat stream error:', err);
      const fallbackText =
        streamStarted && aiText
          ? `${aiText}\n\n(Connection interrupted — feel free to ask again if that looks cut off.)`
          : `Sorry, I'm having trouble connecting right now. Please try again in a moment.`;
      setMessages((prev) =>
        prev.map((msg) => (msg.id === agentMsgId ? { ...msg, text: fallbackText } : msg))
      );
    } finally {
      setIsTyping(false);
    }
  };

  // BUG-15 fixed: visitor identity is seeded first, THEN we fire any
  // initialQuery — previously two separate useEffects could race.
  useEffect(() => {
    // Seed visitor + conversation identity
    visitorIdRef.current = getOrCreateVisitorId(siteId);
    conversationIdRef.current = getStoredConversationId(siteId);
    console.log('[Widget] init — siteId:', siteId, 'visitorId:', visitorIdRef.current, 'restoredConversationId:', conversationIdRef.current);

    // Fire initialQuery only after identity is ready
    if (!initialHandledRef.current) {
      const initialQuery = searchParams.get('initialQuery');
      if (initialQuery && initialQuery.trim()) {
        initialHandledRef.current = true;
        handleSend(initialQuery.trim());
      }
    }

    const handleMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'ai-widget-query' && event.data.query) {
        handleSend(event.data.query.trim());
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [searchParams, siteId]);

  // Auto-scroll chat window to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  return (
    <>
      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }
        html, body {
          width: 100%;
          height: 100%;
          background: transparent !important;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          overflow: hidden;
        }

        .frame-container {
          display: flex;
          flex-direction: column;
          height: 100%;
          padding: 8px;
          gap: 12px;
          justify-content: flex-end;
          animation: frameFadeIn 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }

        @keyframes frameFadeIn {
          from {
            opacity: 0;
            transform: translateY(16px) scale(0.96);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }

        /* MAIN CHAT CONTAINER */
        .chat-card {
          flex: 1;
          background: #ffffff;
          border-radius: 24px;
          box-shadow: 0 12px 32px rgba(0,0,0,0.12), 0 2px 6px rgba(0,0,0,0.06);
          border: 1px solid rgba(0,0,0,0.08);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        /* HEADER */
        .chat-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 16px 20px;
          background: #ffffff;
          border-bottom: 1px solid #f1f5f9;
        }
        .agent-info {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .agent-avatar {
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: ${primaryColor};
          color: #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 15px;
          font-weight: 600;
          overflow: hidden;
        }
        .agent-avatar img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .agent-names {
          display: flex;
          flex-direction: column;
        }
        .agent-name {
          font-weight: 600;
          font-size: 15px;
          color: #0f172a;
          line-height: 1.2;
        }
        .agent-title {
          font-size: 12px;
          color: #64748b;
          font-weight: 400;
        }
        .close-btn {
          background: transparent;
          border: none;
          cursor: pointer;
          color: #64748b;
          padding: 6px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 50%;
          transition: background 0.15s ease;
        }
        .close-btn:hover {
          background: #f1f5f9;
          color: #0f172a;
        }

        /* MESSAGES BODY */
        .chat-messages {
          flex: 1;
          overflow-y: auto;
          padding: 16px 20px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .message-row {
          display: flex;
          width: 100%;
        }
        .message-row.user { justify-content: flex-end; }
        .message-row.agent { justify-content: flex-start; }

        .bubble {
          max-width: 85%;
          padding: 12px 16px;
          font-size: 14px;
          line-height: 1.45;
          border-radius: 18px;
          word-break: break-word;
        }
        .bubble.user {
          background: ${primaryColor};
          color: #ffffff;
          border-bottom-right-radius: 4px;
        }
        .bubble.agent {
          background: #f1f5f9;
          color: #0f172a;
          border-bottom-left-radius: 4px;
        }

        .msg-sources {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
          margin-top: 8px;
          padding-top: 8px;
          border-top: 1px solid rgba(15, 23, 42, 0.08);
        }
        .msg-sources-label {
          font-size: 10px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #64748b;
        }
        .msg-source-pill {
          font-size: 11px;
          font-weight: 600;
          color: #475569;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 999px;
          padding: 3px 9px;
          text-decoration: none;
          max-width: 180px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        a.msg-source-pill:hover {
          color: ${primaryColor};
          border-color: ${primaryColor};
        }

        .typing-dots {
          display: flex;
          align-items: center;
          gap: 4px;
          padding: 12px 16px;
          background: #f1f5f9;
          border-radius: 18px;
          width: max-content;
        }
        .typing-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #94a3b8;
          animation: typingBlink 1.4s infinite ease-in-out both;
        }
        .typing-dot:nth-child(1) { animation-delay: 0s; }
        .typing-dot:nth-child(2) { animation-delay: 0.2s; }
        .typing-dot:nth-child(3) { animation-delay: 0.4s; }

        @keyframes typingBlink {
          0%, 80%, 100% { transform: scale(0.6); opacity: 0.4; }
          40% { transform: scale(1); opacity: 1; }
        }

        /* FOOTER BRANDING */
        .chat-footer {
          padding: 10px 20px;
          text-align: center;
          border-top: 1px solid #f8fafc;
        }
        .powered-by {
          font-size: 11px;
          color: #94a3b8;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 4px;
          text-decoration: none;
          cursor: pointer;
          transition: color 0.15s ease;
        }
        .powered-by:hover {
          color: #475569;
        }
        .powered-by:hover strong {
          text-decoration: underline;
        }

        /* BOTTOM INPUT DOCK */
        .input-dock {
          background: #ffffff;
          border-radius: 24px;
          box-shadow: 0 12px 32px rgba(0,0,0,0.12), 0 2px 6px rgba(0,0,0,0.06);
          border: 1px solid rgba(0,0,0,0.08);
          padding: 10px 12px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        /* SUGGESTION CHIPS */
        .chips-scroll {
          display: flex;
          gap: 8px;
          overflow-x: auto;
          scrollbar-width: none;
          padding-bottom: 2px;
        }
        .chips-scroll::-webkit-scrollbar { display: none; }
        .chip {
          white-space: nowrap;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 18px;
          padding: 8px 14px;
          font-size: 13px;
          color: #334155;
          cursor: pointer;
          transition: background 0.15s ease;
        }
        .chip:hover { background: #f1f5f9; color: #0f172a; }
        .chip:disabled { opacity: 0.5; cursor: not-allowed; }

        /* INPUT FIELD */
        .input-wrapper {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding-left: 8px;
        }
        .input-wrapper input {
          width: 100%;
          border: none;
          outline: none;
          font-size: 14px;
          color: #0f172a;
          background: transparent;
        }
        .input-wrapper input::placeholder { color: #94a3b8; }
        .input-wrapper input:disabled { cursor: not-allowed; opacity: 0.7; }
        .send-btn {
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: #e2e8f0;
          border: none;
          color: #64748b;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          transition: all 0.15s ease;
        }
        .send-btn.active {
          background: ${primaryColor};
          color: #ffffff;
        }
        .send-btn:disabled {
          cursor: not-allowed;
        }
        .send-spinner {
          width: 14px;
          height: 14px;
          border-radius: 50%;
          border: 2px solid rgba(100, 116, 139, 0.3);
          border-top-color: #64748b;
          animation: sendSpin 0.7s linear infinite;
        }
        @keyframes sendSpin {
          to { transform: rotate(360deg); }
        }
      `}</style>

      <div className="frame-container">
        {/* CARD 1: MAIN CHAT BOX */}
        <div className="chat-card">
          <div className="chat-header">
            <div className="agent-info">
              <div className="agent-avatar">
                {config?.botAvatar ? (
                  // BUG-17 fixed: hide broken image and fall back to emoji
                  <img
                    src={config.botAvatar}
                    alt={botName}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                      e.currentTarget.parentElement!.textContent = '✨';
                    }}
                  />
                ) : (
                  '✨'
                )}
              </div>
              <div className="agent-names">
                <span className="agent-name">{botName}</span>
                <span className="agent-title">{siteName} Assistant</span>
              </div>
            </div>
            <button className="close-btn" onClick={handleClose} title="Close Assistant">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <div className="chat-messages">
            {configLoading ? (
              // PAIN POINT (fixed): the widget used to render a fully blank
              // white panel between iframe mount and the config fetch
              // resolving — no spinner, no skeleton, nothing. On a slow
              // connection this looked broken for up to a couple seconds.
              <div className="message-row agent">
                <div className="typing-dots">
                  <div className="typing-dot" />
                  <div className="typing-dot" />
                  <div className="typing-dot" />
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => (
                  <div key={msg.id} className={`message-row ${msg.sender}`}>
                    <div className={`bubble ${msg.sender}`}>
                      {/* BUG-13 fixed: render markdown so bold, lists, code blocks display correctly */}
                      {msg.sender === 'agent' ? (
                        <ReactMarkdown
                          components={{
                            // Keep links safe and opening in new tab
                            a: ({ href, children }) => (
                              <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: primaryColor, textDecoration: 'underline' }}>{children}</a>
                            ),
                            // Prevent markdown from injecting block-level elements that break bubble layout
                            p: ({ children }) => <span style={{ display: 'block', marginBottom: '4px' }}>{children}</span>,
                            code: ({ children }) => <code style={{ background: 'rgba(0,0,0,0.08)', borderRadius: '4px', padding: '1px 5px', fontSize: '12px', fontFamily: 'monospace' }}>{children}</code>,
                            pre: ({ children }) => <pre style={{ background: 'rgba(0,0,0,0.08)', borderRadius: '6px', padding: '8px', fontSize: '12px', overflowX: 'auto', marginTop: '4px' }}>{children}</pre>,
                            ul: ({ children }) => <ul style={{ paddingLeft: '16px', marginTop: '4px' }}>{children}</ul>,
                            ol: ({ children }) => <ol style={{ paddingLeft: '16px', marginTop: '4px' }}>{children}</ol>,
                            strong: ({ children }) => <strong style={{ fontWeight: 700 }}>{children}</strong>,
                          }}
                        >
                          {msg.text}
                        </ReactMarkdown>
                      ) : (
                        msg.text
                      )}
                      {msg.sources && msg.sources.length > 0 && (
                        <div className="msg-sources">
                          <span className="msg-sources-label">Sources:</span>
                          {msg.sources.map((s, i) => (
                            s.url ? (
                              <a
                                key={i}
                                href={s.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="msg-source-pill"
                              >
                                {s.title}
                              </a>
                            ) : (
                              <span key={i} className="msg-source-pill">{s.title}</span>
                            )
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {isTyping && (
                  <div className="message-row agent">
                    <div className="typing-dots">
                      <div className="typing-dot" />
                      <div className="typing-dot" />
                      <div className="typing-dot" />
                    </div>
                  </div>
                )}
              </>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="chat-footer">
            {/* BUG-18 fixed: show product brand, not the customer's own site name */}
            <a
              href="https://flowdexx.com"
              target="_blank"
              rel="noopener noreferrer"
              className="powered-by"
            >
              Powered by <strong>Flowdexx</strong>
            </a>
          </div>
        </div>

        {/* CARD 2: BOTTOM INPUT DOCK */}
        <div className="input-dock">
          {/* PAIN POINT (fixed): chips used to render unconditionally for
              the entire conversation, permanently cluttering the input
              dock after the visitor had already started chatting. Only
              show them before the visitor's first message. */}
          {messages.filter((m) => m.sender === 'user').length === 0 && (
            <div className="chips-scroll">
              {suggestions.map((chipText, idx) => (
                <button key={idx} className="chip" onClick={() => handleSend(chipText)} disabled={isTyping}>
                  {chipText}
                </button>
              ))}
            </div>
          )}

          <div className="input-wrapper">
            <input
              type="text"
              placeholder={isTyping ? `${botName} is typing...` : (config?.launcherPlaceholder || 'Ask me anything...')}
              value={inputQuery}
              // BUG-12: enforce max length in the input field too
              maxLength={MAX_MESSAGE_LENGTH}
              onChange={(e) => setInputQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              disabled={isTyping}
            />
            <button
              className={`send-btn ${inputQuery.trim() && !isTyping ? 'active' : ''}`}
              onClick={() => handleSend()}
              disabled={isTyping || !inputQuery.trim()}
              aria-busy={isTyping}
            >
              {isTyping ? (
                <span className="send-spinner" />
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="12" y1="19" x2="12" y2="5" />
                  <polyline points="5 12 12 5 19 12" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

export default function WidgetFrame() {
  return (
    <Suspense fallback={<div style={{ color: '#94a3b8', padding: 16, fontSize: 13 }}>Loading AI Assistant...</div>}>
      <WidgetFrameContent />
    </Suspense>
  );
}
