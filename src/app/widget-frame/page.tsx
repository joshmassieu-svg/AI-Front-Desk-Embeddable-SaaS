'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import type { PublicWidgetConfig } from '@/lib/security';

interface ChatMessage {
  id: string;
  sender: 'user' | 'ai' | 'human_agent';
  agentName?: string | null;
  text: string;
  sources?: { title: string; url?: string }[];
}

function getOrCreateVisitorId(siteId: string): string {
  const key = `aiwidget_visitor_${siteId}`;
  try {
    const existing = window.localStorage.getItem(key);
    if (existing) return existing;
    const fresh =
      'vis_' +
      (window.crypto?.randomUUID?.() ||
        `${Date.now()}_${Math.random().toString(36).slice(2)}`);
    window.localStorage.setItem(key, fresh);
    return fresh;
  } catch {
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
  } catch {
    // ignore private-mode storage errors
  }
}

function hasSubmittedLead(siteId: string): boolean {
  try {
    return window.localStorage.getItem(`aiwidget_lead_${siteId}`) === '1';
  } catch {
    return false;
  }
}

function markLeadSubmitted(siteId: string) {
  try {
    window.localStorage.setItem(`aiwidget_lead_${siteId}`, '1');
  } catch {
    // ignore
  }
}

function getParentUrl(): string {
  try {
    return window.parent.location.href;
  } catch {
    return document.referrer || window.location.href;
  }
}

function WidgetFrameContent() {
  const searchParams = useSearchParams();
  const siteId = searchParams.get('siteId') || searchParams.get('websiteId') || 'site_default';

  const [config, setConfig] = useState<PublicWidgetConfig | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [configLoading, setConfigLoading] = useState(true);
  const [inputQuery, setInputQuery] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [prefersDark, setPrefersDark] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setPrefersDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersDark(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Live human handoff state
  const [convStatus, setConvStatus] = useState<'ai' | 'human_requested' | 'human_active' | 'resolved'>('ai');
  const [assignedAgent, setAssignedAgent] = useState<string | null>(null);

  // Lead capture form state
  const [leadSubmitted, setLeadSubmitted] = useState(false);
  const [showLeadForm, setShowLeadForm] = useState(false);
  const [leadDismissed, setLeadDismissed] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadCompany, setLeadCompany] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadError, setLeadError] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const initialHandledRef = useRef(false);
  const visitorIdRef = useRef<string>('');
  const conversationIdRef = useRef<string | null>(null);
  const welcomeMsgRef = useRef<string>('👋 Welcome! How can I assist you today?');
  const isTypingRef = useRef(false);

  useEffect(() => {
    isTypingRef.current = isTyping;
  }, [isTyping]);

  // 1. Fetch safe public widget config + restore any existing chat history
  useEffect(() => {
    if (!siteId) return;

    visitorIdRef.current = getOrCreateVisitorId(siteId);
    conversationIdRef.current = getStoredConversationId(siteId);
    setLeadSubmitted(hasSubmittedLead(siteId));

    let cancelled = false;

    async function loadHistory(welcomeText: string) {
      if (!visitorIdRef.current) return;
      try {
        const res = await fetch(
          `/api/v1/widget/messages?siteId=${encodeURIComponent(siteId)}&visitorId=${encodeURIComponent(visitorIdRef.current)}`
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (data.conversationId) {
          conversationIdRef.current = data.conversationId;
          storeConversationId(siteId, data.conversationId);
        }
        if (data.status) setConvStatus(data.status);
        if (data.assignedAgent !== undefined) setAssignedAgent(data.assignedAgent);

        if (Array.isArray(data.messages) && data.messages.length > 0) {
          const restored: ChatMessage[] = [
            { id: 'init_welcome', sender: 'ai', text: welcomeText },
            ...data.messages.map((m: any) => ({
              id: m.id,
              sender: (m.sender === 'visitor' ? 'user' : m.sender === 'agent' ? 'human_agent' : 'ai') as ChatMessage['sender'],
              agentName: m.agentName || null,
              text: m.content,
              sources: Array.isArray(m.sources) ? m.sources : undefined,
            })),
          ];
          setMessages(restored);
        }
      } catch (err) {
        console.warn('[Widget] Could not restore chat history:', err);
      }
    }

    function applyFallback() {
      const welcomeText = '👋 Welcome! How can I assist you today?';
      welcomeMsgRef.current = welcomeText;
      setMessages([{ id: 'init_welcome_default', sender: 'ai', text: welcomeText }]);
      setConfigLoading(false);
    }

    async function fetchConfig(isRetry: boolean): Promise<void> {
      try {
        const res = await fetch(`/api/v1/widget/config?siteId=${encodeURIComponent(siteId)}`);
        if (res.status === 503 && !isRetry) {
          await new Promise((r) => setTimeout(r, 800));
          return fetchConfig(true);
        }
        const data = await res.json();
        if (cancelled) return;
        if (res.ok && data && !data.error) {
          setConfig(data);
          const welcomeText =
            data.onlineStatus === 'offline' && data.offlineMessage
              ? data.offlineMessage
              : data.welcomeMessage || '👋 Welcome! How can I assist you today?';
          welcomeMsgRef.current = welcomeText;
          setMessages([{ id: 'init_welcome', sender: 'ai', text: welcomeText }]);

          if (data.onlineStatus === 'offline' && data.leadFormEnabled && !hasSubmittedLead(siteId)) {
            setShowLeadForm(true);
          }

          await loadHistory(welcomeText);
          if (!cancelled) setConfigLoading(false);
        } else {
          applyFallback();
        }
      } catch (err) {
        console.error('Error loading widget config:', err);
        if (!cancelled) applyFallback();
      }
    }

    fetchConfig(false);
    return () => {
      cancelled = true;
    };
  }, [siteId]);

  // 2. Live sync polling: picks up human agent replies & status updates from Live Support Inbox
  useEffect(() => {
    if (!siteId) return;

    const interval = setInterval(async () => {
      if (isTypingRef.current || !conversationIdRef.current || !visitorIdRef.current) return;
      try {
        const res = await fetch(
          `/api/v1/widget/messages?siteId=${encodeURIComponent(siteId)}&visitorId=${encodeURIComponent(visitorIdRef.current)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.status) setConvStatus(data.status);
        if (data.assignedAgent !== undefined) setAssignedAgent(data.assignedAgent);

        if (Array.isArray(data.messages) && data.messages.length > 0) {
          setMessages((prev) => {
            // Only replace when server has new messages (e.g. a live human reply arrived)
            const currentNonWelcome = prev.filter((m) => !m.id.startsWith('init_welcome')).length;
            if (data.messages.length <= currentNonWelcome) return prev;
            return [
              { id: 'init_welcome', sender: 'ai', text: welcomeMsgRef.current },
              ...data.messages.map((m: any) => ({
                id: m.id,
                sender: (m.sender === 'visitor' ? 'user' : m.sender === 'agent' ? 'human_agent' : 'ai') as ChatMessage['sender'],
                agentName: m.agentName || null,
                text: m.content,
                sources: Array.isArray(m.sources) ? m.sources : undefined,
              })),
            ];
          });
        }
      } catch {
        // silent retry on next poll
      }
    }, 3500);

    return () => clearInterval(interval);
  }, [siteId]);

  const suggestions =
    config?.suggestedQuestions && config.suggestedQuestions.length > 0
      ? config.suggestedQuestions
      : ['What features do you offer?', 'Pricing & Plans', 'How to contact support?'];

  const botName = config?.botName || 'AI Assistant';
  const siteName = config?.name || 'AI Assistant Platform';
  const primaryColor = config?.primaryColor || '#536df4';
  const MAX_MESSAGE_LENGTH = 1000;

  const handleClose = () => {
    window.parent.postMessage({ type: 'ai-widget-close' }, '*');
  };

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadEmail.trim()) {
      setLeadError('Please enter your email address.');
      return;
    }

    setLeadError(null);
    setLeadSubmitting(true);
    try {
      const res = await fetch('/api/v1/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          websiteId: siteId,
          conversationId: conversationIdRef.current || undefined,
          name: leadName.trim() || undefined,
          email: leadEmail.trim(),
          phone: leadPhone.trim() || undefined,
          company: leadCompany.trim() || undefined,
          sourceUrl: getParentUrl(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save your details.');
      }

      markLeadSubmitted(siteId);
      setLeadSubmitted(true);
      setShowLeadForm(false);
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          sender: 'ai',
          text: `Thanks${leadName.trim() ? `, ${leadName.trim()}` : ''}! We've received your contact details and our team can follow up with you at **${leadEmail.trim()}**.`,
        },
      ]);
    } catch (err: any) {
      setLeadError(err?.message || 'Could not submit right now. Please try again.');
    } finally {
      setLeadSubmitting(false);
    }
  };

  const handleSend = async (textToSend?: string) => {
    const rawQuery = textToSend || inputQuery;
    const query = rawQuery.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!query || isTypingRef.current) return;

    const userMsg: ChatMessage = { id: crypto.randomUUID(), sender: 'user', text: query };
    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInputQuery('');

    setIsTyping(true);

    const agentMsgId = crypto.randomUUID();
    setMessages((prev) => [...prev, { id: agentMsgId, sender: 'ai', text: '' }]);

    let aiText = '';
    let aiSources: { title: string; url?: string }[] = [];
    let streamStarted = false;
    let pausedForHuman = false;
    let triggerLeadPrompt = false;

    try {
      const response = await fetch('/api/v1/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          websiteId: siteId,
          visitorId: visitorIdRef.current,
          message: query,
          conversationId: conversationIdRef.current,
          currentUrl: getParentUrl(),
        }),
      });

      if (response.status === 429) {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === agentMsgId
              ? { ...msg, text: 'You are sending messages a little too fast — please wait a few seconds and try again.' }
              : msg
          )
        );
        return;
      }

      if (!response.ok || !response.body) {
        throw new Error('Failed to stream response');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        streamStarted = true;

        sseBuffer += decoder.decode(value, { stream: true });
        const frames = sseBuffer.split('\n\n');
        sseBuffer = frames.pop() ?? '';

        for (const frame of frames) {
          const line = frame.trim();
          if (!line.startsWith('data: ')) continue;
          if (line === 'data: [DONE]') continue;

          try {
            const payload = JSON.parse(line.slice(6));
            if (payload.conversationId && payload.conversationId !== conversationIdRef.current) {
              conversationIdRef.current = payload.conversationId;
              storeConversationId(siteId, payload.conversationId);
            }
            if (payload.status) {
              setConvStatus(payload.status);
              if (payload.status === 'human_requested') triggerLeadPrompt = true;
            }
            if (payload.assignedAgent) {
              setAssignedAgent(payload.assignedAgent);
            }
            if (payload.pausedForHuman) {
              pausedForHuman = true;
            }
            if (payload.limitReached) {
              triggerLeadPrompt = true;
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

      if (pausedForHuman) {
        // Human agent is actively handling this conversation — drop empty AI placeholder
        setMessages((prev) => prev.filter((msg) => msg.id !== agentMsgId));
      } else {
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
      }

      // Gently offer the lead capture card after the first exchange (or on handoff/limit)
      if (config?.leadFormEnabled && !leadSubmitted && !leadDismissed) {
        const userCount = messages.filter((m) => m.sender === 'user').length + 1;
        if (triggerLeadPrompt || userCount >= 2) {
          setShowLeadForm(true);
        }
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

  // Handle initialQuery + parent window messages
  useEffect(() => {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, siteId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping, showLeadForm]);

  const statusSubtitle =
    convStatus === 'human_active'
      ? `Live Agent${assignedAgent ? ` • ${assignedAgent}` : ''}`
      : convStatus === 'human_requested'
      ? 'Connecting to a human agent...'
      : config?.onlineStatus === 'offline'
      ? 'Currently offline'
      : config?.onlineStatus === 'away'
      ? 'Currently away'
      : `${siteName} Assistant`;

  const statusDotColor =
    convStatus === 'human_active'
      ? '#10b981'
      : convStatus === 'human_requested'
      ? '#f59e0b'
      : config?.onlineStatus === 'offline'
      ? '#94a3b8'
      : config?.onlineStatus === 'away'
      ? '#f59e0b'
      : '#22c55e';

  const isDark = config?.theme === 'dark' || (config?.theme === 'auto' && prefersDark);
  const cardRadius = Math.max(4, Math.min(28, Number(config?.borderRadius ?? 16)));
  const dockRadius = Math.max(8, Math.min(28, cardRadius));

  const surfaceBg = isDark ? '#0f172a' : '#ffffff';
  const headerBg = isDark ? '#1e293b' : '#ffffff';
  const borderCol = isDark ? '#334155' : 'rgba(0,0,0,0.08)';
  const subtleBorder = isDark ? '#334155' : '#f1f5f9';
  const textPrimary = isDark ? '#f8fafc' : '#0f172a';
  const textMuted = isDark ? '#94a3b8' : '#64748b';
  const aiBubbleBg = isDark ? '#1e293b' : '#f1f5f9';
  const aiBubbleText = isDark ? '#f1f5f9' : '#0f172a';
  const humanBubbleBg = isDark ? '#064e3b' : '#ecfdf5';
  const humanBubbleText = isDark ? '#ecfdf5' : '#064e3b';
  const humanBubbleBorder = isDark ? '#047857' : '#a7f3d0';
  const leadCardBg = isDark ? '#1e293b' : '#f8fafc';
  const leadCardBorder = isDark ? '#334155' : '#e2e8f0';
  const leadInputBg = isDark ? '#0f172a' : '#ffffff';
  const leadInputBorder = isDark ? '#475569' : '#cbd5e1';
  const chipBg = isDark ? '#1e293b' : '#f8fafc';
  const chipHoverBg = isDark ? '#334155' : '#f1f5f9';
  const chipText = isDark ? '#e2e8f0' : '#334155';
  const sendInactiveBg = isDark ? '#334155' : '#e2e8f0';
  const sendInactiveColor = isDark ? '#94a3b8' : '#64748b';
  const sourcePillBg = isDark ? '#0f172a' : '#ffffff';
  const sourcePillText = isDark ? '#cbd5e1' : '#475569';
  const codeBg = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';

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
          from { opacity: 0; transform: translateY(16px) scale(0.96); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .chat-card {
          flex: 1;
          background: ${surfaceBg};
          border-radius: ${cardRadius}px;
          box-shadow: 0 12px 32px rgba(0,0,0,${isDark ? '0.35' : '0.12'}), 0 2px 6px rgba(0,0,0,0.06);
          border: 1px solid ${borderCol};
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }
        .chat-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 14px 18px;
          background: ${headerBg};
          border-bottom: 1px solid ${subtleBorder};
        }
        .agent-info { display: flex; align-items: center; gap: 10px; min-width: 0; }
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
          flex-shrink: 0;
        }
        .agent-avatar img { width: 100%; height: 100%; object-fit: cover; }
        .agent-names { display: flex; flex-direction: column; min-width: 0; }
        .agent-name { font-weight: 600; font-size: 15px; color: ${textPrimary}; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .agent-title { font-size: 11px; color: ${textMuted}; font-weight: 500; display: flex; align-items: center; gap: 5px; }
        .status-dot { width: 7px; height: 7px; border-radius: 50%; background: ${statusDotColor}; flex-shrink: 0; }
        .header-actions { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
        .icon-btn {
          background: transparent;
          border: none;
          cursor: pointer;
          color: ${textMuted};
          padding: 6px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 999px;
          transition: background 0.15s ease, color 0.15s ease;
          font-size: 11px;
          font-weight: 600;
          gap: 4px;
        }
        .icon-btn:hover { background: ${chipHoverBg}; color: ${textPrimary}; }
        .chat-messages {
          flex: 1;
          overflow-y: auto;
          padding: 16px 18px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .message-row { display: flex; flex-direction: column; width: 100%; }
        .message-row.user { align-items: flex-end; }
        .message-row.ai, .message-row.human_agent { align-items: flex-start; }
        .sender-tag {
          font-size: 10px;
          font-weight: 700;
          color: ${isDark ? '#34d399' : '#059669'};
          margin-bottom: 3px;
          margin-left: 4px;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .bubble {
          max-width: 85%;
          padding: 11px 15px;
          font-size: 14px;
          line-height: 1.45;
          border-radius: 18px;
          word-break: break-word;
        }
        .bubble.user { background: ${primaryColor}; color: #ffffff; border-bottom-right-radius: 4px; }
        .bubble.ai { background: ${aiBubbleBg}; color: ${aiBubbleText}; border-bottom-left-radius: 4px; }
        .bubble.human_agent { background: ${humanBubbleBg}; color: ${humanBubbleText}; border: 1px solid ${humanBubbleBorder}; border-bottom-left-radius: 4px; }
        .msg-sources { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; padding-top: 8px; border-top: 1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15, 23, 42, 0.08)'}; }
        .msg-sources-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: ${textMuted}; }
        .msg-source-pill { font-size: 11px; font-weight: 600; color: ${sourcePillText}; background: ${sourcePillBg}; border: 1px solid ${leadCardBorder}; border-radius: 999px; padding: 3px 9px; text-decoration: none; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        a.msg-source-pill:hover { color: ${primaryColor}; border-color: ${primaryColor}; }

        /* LEAD CAPTURE CARD */
        .lead-card {
          background: ${leadCardBg};
          border: 1px solid ${leadCardBorder};
          border-radius: 16px;
          padding: 14px;
          display: flex;
          flex-direction: column;
          gap: 8px;
          margin-top: 4px;
        }
        .lead-card-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .lead-card-title { font-size: 13px; font-weight: 700; color: ${textPrimary}; }
        .lead-dismiss { background: none; border: none; color: ${textMuted}; font-size: 11px; cursor: pointer; }
        .lead-dismiss:hover { color: ${textPrimary}; }
        .lead-input {
          width: 100%;
          padding: 8px 11px;
          border-radius: 10px;
          border: 1px solid ${leadInputBorder};
          background: ${leadInputBg};
          font-size: 13px;
          color: ${textPrimary};
          outline: none;
        }
        .lead-input::placeholder { color: ${textMuted}; }
        .lead-input:focus { border-color: ${primaryColor}; }
        .lead-error { font-size: 11px; color: #f43f5e; font-weight: 600; }
        .lead-submit {
          width: 100%;
          padding: 9px 12px;
          border: none;
          border-radius: 10px;
          background: ${primaryColor};
          color: #ffffff;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        .lead-submit:disabled { opacity: 0.6; cursor: not-allowed; }

        .typing-dots { display: flex; align-items: center; gap: 4px; padding: 12px 16px; background: ${aiBubbleBg}; border-radius: 18px; width: max-content; }
        .typing-dot { width: 6px; height: 6px; border-radius: 50%; background: #94a3b8; animation: typingBlink 1.4s infinite ease-in-out both; }
        .typing-dot:nth-child(1) { animation-delay: 0s; }
        .typing-dot:nth-child(2) { animation-delay: 0.2s; }
        .typing-dot:nth-child(3) { animation-delay: 0.4s; }
        @keyframes typingBlink { 0%, 80%, 100% { transform: scale(0.6); opacity: 0.4; } 40% { transform: scale(1); opacity: 1; } }

        .chat-footer { padding: 10px 20px; text-align: center; border-top: 1px solid ${subtleBorder}; }
        .powered-by { font-size: 11px; color: ${textMuted}; display: inline-flex; align-items: center; justify-content: center; gap: 4px; text-decoration: none; cursor: pointer; transition: color 0.15s ease; }
        .powered-by:hover { color: ${textPrimary}; }
        .powered-by:hover strong { text-decoration: underline; }

        .input-dock {
          background: ${surfaceBg};
          border-radius: ${dockRadius}px;
          box-shadow: 0 12px 32px rgba(0,0,0,${isDark ? '0.35' : '0.12'}), 0 2px 6px rgba(0,0,0,0.06);
          border: 1px solid ${borderCol};
          padding: 10px 12px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .chips-scroll { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; }
        .chips-scroll::-webkit-scrollbar { display: none; }
        .chip { white-space: nowrap; background: ${chipBg}; border: 1px solid ${leadCardBorder}; border-radius: 18px; padding: 8px 14px; font-size: 13px; color: ${chipText}; cursor: pointer; transition: background 0.15s ease; }
        .chip:hover { background: ${chipHoverBg}; color: ${textPrimary}; }
        .chip:disabled { opacity: 0.5; cursor: not-allowed; }
        .input-wrapper { display: flex; align-items: center; justify-content: space-between; padding-left: 8px; }
        .input-wrapper input { width: 100%; border: none; outline: none; font-size: 14px; color: ${textPrimary}; background: transparent; }
        .input-wrapper input::placeholder { color: ${textMuted}; }
        .input-wrapper input:disabled { cursor: not-allowed; opacity: 0.7; }
        .send-btn { width: 34px; height: 34px; border-radius: 50%; background: ${sendInactiveBg}; border: none; color: ${sendInactiveColor}; cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: all 0.15s ease; }
        .send-btn.active { background: ${primaryColor}; color: #ffffff; }
        .send-btn:disabled { cursor: not-allowed; }
        .send-spinner { width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgba(100, 116, 139, 0.3); border-top-color: ${textMuted}; animation: sendSpin 0.7s linear infinite; }
        @keyframes sendSpin { to { transform: rotate(360deg); } }
      `}</style>

      <div className="frame-container">
        <div className="chat-card">
          <div className="chat-header">
            <div className="agent-info">
              <div className="agent-avatar">
                {config?.botAvatar ? (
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
                <span className="agent-title">
                  <span className="status-dot" />
                  {statusSubtitle}
                </span>
              </div>
            </div>

            <div className="header-actions">
              {config?.leadFormEnabled && !leadSubmitted && !showLeadForm && (
                <button
                  className="icon-btn"
                  onClick={() => setShowLeadForm(true)}
                  title="Leave your contact details"
                >
                  Contact
                </button>
              )}
              <button className="icon-btn" onClick={handleClose} title="Close Assistant">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          </div>

          <div className="chat-messages">
            {configLoading ? (
              <div className="message-row ai">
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
                    {msg.sender === 'human_agent' && (
                      <span className="sender-tag">
                        Live Support{msg.agentName ? ` • ${msg.agentName}` : ''}
                      </span>
                    )}
                    <div className={`bubble ${msg.sender}`}>
                      {msg.sender !== 'user' ? (
                        <ReactMarkdown
                          components={{
                            a: ({ href, children }) => (
                              <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: primaryColor, textDecoration: 'underline' }}>
                                {children}
                              </a>
                            ),
                            p: ({ children }) => <span style={{ display: 'block', marginBottom: '4px' }}>{children}</span>,
                            code: ({ children }) => (
                              <code style={{ background: codeBg, borderRadius: '4px', padding: '1px 5px', fontSize: '12px', fontFamily: 'monospace' }}>
                                {children}
                              </code>
                            ),
                            pre: ({ children }) => (
                              <pre style={{ background: codeBg, borderRadius: '6px', padding: '8px', fontSize: '12px', overflowX: 'auto', marginTop: '4px' }}>
                                {children}
                              </pre>
                            ),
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
                          {msg.sources.map((s, i) =>
                            s.url ? (
                              <a key={i} href={s.url} target="_blank" rel="noopener noreferrer" className="msg-source-pill">
                                {s.title}
                              </a>
                            ) : (
                              <span key={i} className="msg-source-pill">
                                {s.title}
                              </span>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {isTyping && (
                  <div className="message-row ai">
                    <div className="typing-dots">
                      <div className="typing-dot" />
                      <div className="typing-dot" />
                      <div className="typing-dot" />
                    </div>
                  </div>
                )}

                {showLeadForm && !leadSubmitted && config?.leadFormEnabled && (
                  <form className="lead-card" onSubmit={handleLeadSubmit}>
                    <div className="lead-card-header">
                      <span className="lead-card-title">
                        {config.leadFormTitle || 'Want our team to follow up?'}
                      </span>
                      <button
                        type="button"
                        className="lead-dismiss"
                        onClick={() => {
                          setShowLeadForm(false);
                          setLeadDismissed(true);
                        }}
                      >
                        Later
                      </button>
                    </div>
                    {config.leadFields?.name !== false && (
                      <input
                        className="lead-input"
                        type="text"
                        placeholder="Your name"
                        value={leadName}
                        onChange={(e) => setLeadName(e.target.value)}
                      />
                    )}
                    <input
                      className="lead-input"
                      type="email"
                      required
                      placeholder="Email address *"
                      value={leadEmail}
                      onChange={(e) => setLeadEmail(e.target.value)}
                    />
                    {config.leadFields?.phone && (
                      <input
                        className="lead-input"
                        type="tel"
                        placeholder="Phone number"
                        value={leadPhone}
                        onChange={(e) => setLeadPhone(e.target.value)}
                      />
                    )}
                    {config.leadFields?.company && (
                      <input
                        className="lead-input"
                        type="text"
                        placeholder="Company"
                        value={leadCompany}
                        onChange={(e) => setLeadCompany(e.target.value)}
                      />
                    )}
                    {leadError && <div className="lead-error">{leadError}</div>}
                    <button type="submit" className="lead-submit" disabled={leadSubmitting}>
                      {leadSubmitting ? 'Sending...' : 'Send Details'}
                    </button>
                  </form>
                )}
              </>
            )}
            <div ref={chatEndRef} />
          </div>

          {!config?.hideBranding && (
            <div className="chat-footer">
              <a
                href="https://flowdexx.com"
                target="_blank"
                rel="noopener noreferrer"
                className="powered-by"
              >
                Powered by <strong>Flowdexx</strong>
              </a>
            </div>
          )}
        </div>

        <div className="input-dock">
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
              placeholder={
                isTyping
                  ? `${botName} is typing...`
                  : convStatus === 'human_active'
                  ? 'Reply to live support...'
                  : config?.launcherPlaceholder || 'Ask me anything...'
              }
              value={inputQuery}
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
