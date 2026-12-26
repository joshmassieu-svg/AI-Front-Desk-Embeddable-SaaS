'use client';

import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Copy,
  Check,
  Play,
  Users,
  MessageSquareText,
  Database,
  Settings,
  CheckCircle2,
  Loader2,
  ChevronDown,
  Key,
  ExternalLink,
  Search,
} from 'lucide-react';
import { useWebsite } from '@/context/website-context';

const EXAMPLE_PROMPTS = [
  'Give me a quick overview of my website chatbot, leads, and recent chats.',
  'Show me all new leads from this week and list their emails.',
  'What are the most common questions visitors asked in recent conversations?',
  'Search my website knowledge base for pricing details.',
  'Add https://mywebsite.com/faq to my chatbot knowledge base.',
  'Update my chatbot welcome message to "Hi there! Ask me anything about our plans."',
];

export default function ChatGPTPluginPage() {
  const { currentSite, currentSiteId } = useWebsite();
  const [origin, setOrigin] = useState('https://app.flowdexx.com');
  const [activeApp, setActiveApp] = useState<'claude' | 'chatgpt'>('claude');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Built-in live tester state
  const [testingTool, setTestingTool] = useState<string | null>(null);
  const [searchQuestion, setSearchQuestion] = useState('What features or pricing do you offer?');
  const [testResult, setTestResult] = useState<{
    tool: string;
    ok: boolean;
    summary: string;
    data: any;
  } | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOrigin(window.location.origin);
    }
  }, []);

  const mcpUrl = `${origin}/api/mcp`;
  const openapiUrl = `${origin}/api/chatgpt/openapi.json`;
  const apiKey = currentSite?.apiKey || `pk_live_${currentSiteId}`;

  const copyValue = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const runLiveTest = async (tool: string, args: Record<string, any> = {}) => {
    setTestingTool(tool);
    setTestResult(null);
    try {
      const res = await fetch(`/api/chatgpt/tools/${tool}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(args),
      });
      const json = await res.json();
      setTestResult({
        tool,
        ok: res.ok && !json.isError,
        summary: json.summary || json.error || 'Completed',
        data: json.data ?? json,
      });
    } catch (err: any) {
      setTestResult({
        tool,
        ok: false,
        summary: err?.message || 'Could not reach the plugin endpoint.',
        data: null,
      });
    } finally {
      setTestingTool(null);
    }
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto font-sans pb-10">
      {/* Header */}
      <div className="border-b border-slate-200 pb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-brand-600" /> Claude &amp; ChatGPT Connector
          </h2>
          <p className="text-slate-500 text-xs mt-1">
            Connect{' '}
            <span className="text-brand-600 font-semibold">
              {currentSite?.name || currentSiteId}
            </span>{' '}
            directly inside Claude.ai or ChatGPT so you can check leads, read chats, train your bot, and update settings by chatting.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <span className="w-2 h-2 rounded-full bg-emerald-500" /> Ready to Connect
        </span>
      </div>

      {/* Step-by-step connection card */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Your Connector Link</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              One link works for both Claude.ai and ChatGPT — no coding required.
            </p>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setActiveApp('claude')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                activeApp === 'claude'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Claude.ai
            </button>
            <button
              type="button"
              onClick={() => setActiveApp('chatgpt')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                activeApp === 'chatgpt'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              ChatGPT
            </button>
          </div>
        </div>

        {/* Copyable Plugin URL */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="font-mono text-xs text-slate-800 break-all">{mcpUrl}</div>
          <button
            onClick={() => copyValue('mcpUrl', mcpUrl)}
            className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition shadow-sm shrink-0"
          >
            {copiedField === 'mcpUrl' ? (
              <>
                <Check className="w-4 h-4" /> Copied Link
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" /> Copy Connector Link
              </>
            )}
          </button>
        </div>

        {/* Simple 3-step guide */}
        {activeApp === 'claude' ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-1.5">
              <div className="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center">
                1
              </div>
              <div className="text-xs font-bold text-slate-900 pt-1">Open Claude.ai Connectors</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Go to <strong>claude.ai → Settings → Connectors</strong> and click <strong>Add custom connector</strong>.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-1.5">
              <div className="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center">
                2
              </div>
              <div className="text-xs font-bold text-slate-900 pt-1">Paste Your Connector Link</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Name it <strong>Flowdexx</strong>, paste the link above as the <strong>Remote MCP server URL</strong>, and click <strong>Add</strong>.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-1.5">
              <div className="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center">
                3
              </div>
              <div className="text-xs font-bold text-slate-900 pt-1">Click &ldquo;Connect&rdquo; &amp; Allow</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Click <strong>Connect</strong> next to Flowdexx. Pick your website, click <strong>Allow Claude</strong>, and start chatting!
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-1.5">
              <div className="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center">
                1
              </div>
              <div className="text-xs font-bold text-slate-900 pt-1">Open ChatGPT Settings</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                In ChatGPT, go to <strong>Settings → Apps &amp; Connectors</strong> and click <strong>Create / Add Connector</strong>.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-1.5">
              <div className="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center">
                2
              </div>
              <div className="text-xs font-bold text-slate-900 pt-1">Paste Your Connector Link</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Name it <strong>Flowdexx</strong>, paste the link above, and select <strong>OAuth</strong> sign-in.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-1.5">
              <div className="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center">
                3
              </div>
              <div className="text-xs font-bold text-slate-900 pt-1">Click &ldquo;Allow ChatGPT&rdquo;</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                A Flowdexx screen will pop up. Pick your website, click <strong>Allow ChatGPT</strong>, and start chatting!
              </p>
            </div>
          </div>
        )}
      </div>

      {/* What ChatGPT Can Do */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 text-brand-600 flex items-center justify-center">
            <Users className="w-4 h-4" />
          </div>
          <div className="text-xs font-bold text-slate-900">View Leads</div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            List recent leads, search by name or company, and summarize who reached out.
          </p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <MessageSquareText className="w-4 h-4" />
          </div>
          <div className="text-xs font-bold text-slate-900">Read Customer Chats</div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            See recent visitor conversations, check who needs a human agent, and read full transcripts.
          </p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Database className="w-4 h-4" />
          </div>
          <div className="text-xs font-bold text-slate-900">Search &amp; Add Knowledge</div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Ask questions answered by your website docs, or add new pages and FAQs right from ChatGPT.
          </p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="w-8 h-8 rounded-xl bg-pink-50 text-pink-600 flex items-center justify-center">
            <Settings className="w-4 h-4" />
          </div>
          <div className="text-xs font-bold text-slate-900">Update Bot Settings</div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Change your bot&apos;s name, welcome greeting, colors, starter questions, or online status.
          </p>
        </div>
      </div>

      {/* Live Plugin Tester */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Play className="w-4 h-4 text-brand-600" /> Test Your Plugin Live
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Click any button below to preview the exact live data ChatGPT receives from{' '}
            <strong>{currentSite?.name || 'your website'}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => runLiveTest('get_overview')}
            disabled={!!testingTool}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-brand-50 hover:text-brand-700 hover:border-brand-200 border border-slate-200 text-xs font-semibold text-slate-700 transition flex items-center gap-1.5"
          >
            {testingTool === 'get_overview' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Get Overview
          </button>

          <button
            onClick={() => runLiveTest('list_leads', { limit: 10 })}
            disabled={!!testingTool}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-brand-50 hover:text-brand-700 hover:border-brand-200 border border-slate-200 text-xs font-semibold text-slate-700 transition flex items-center gap-1.5"
          >
            {testingTool === 'list_leads' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Users className="w-3.5 h-3.5" />}
            View Leads
          </button>

          <button
            onClick={() => runLiveTest('list_conversations', { limit: 10 })}
            disabled={!!testingTool}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-brand-50 hover:text-brand-700 hover:border-brand-200 border border-slate-200 text-xs font-semibold text-slate-700 transition flex items-center gap-1.5"
          >
            {testingTool === 'list_conversations' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageSquareText className="w-3.5 h-3.5" />}
            View Recent Chats
          </button>

          <button
            onClick={() => runLiveTest('list_knowledge', { limit: 15 })}
            disabled={!!testingTool}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-brand-50 hover:text-brand-700 hover:border-brand-200 border border-slate-200 text-xs font-semibold text-slate-700 transition flex items-center gap-1.5"
          >
            {testingTool === 'list_knowledge' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
            List Knowledge
          </button>
        </div>

        {/* Quick Knowledge Search Test */}
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={searchQuestion}
            onChange={(e) => setSearchQuestion(e.target.value)}
            placeholder="Ask a question to test your knowledge search..."
            className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-brand-600 focus:bg-white"
          />
          <button
            onClick={() => runLiveTest('search_knowledge', { question: searchQuestion })}
            disabled={!!testingTool || !searchQuestion.trim()}
            className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {testingTool === 'search_knowledge' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            Test Knowledge Search
          </button>
        </div>

        {testResult && (
          <div
            className={`rounded-xl border p-4 space-y-2.5 ${
              testResult.ok
                ? 'bg-emerald-50/50 border-emerald-200'
                : 'bg-rose-50/50 border-rose-200'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <CheckCircle2
                className={`w-4 h-4 ${testResult.ok ? 'text-emerald-600' : 'text-rose-600'}`}
              />
              <span>{testResult.summary}</span>
            </div>
            {testResult.data && (
              <pre className="text-[11px] font-mono bg-slate-900 text-slate-100 p-3.5 rounded-xl overflow-x-auto max-h-64">
                {JSON.stringify(testResult.data, null, 2)}
              </pre>
            )}
          </div>
        )}
      </div>

      {/* Example Prompts */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Things You Can Ask Claude or ChatGPT</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Click any prompt to copy it and try it once connected.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {EXAMPLE_PROMPTS.map((prompt, idx) => (
            <button
              key={idx}
              onClick={() => copyValue(`prompt_${idx}`, prompt)}
              className="p-3.5 rounded-xl bg-slate-50 hover:bg-brand-50/60 border border-slate-200 hover:border-brand-200 text-left flex items-center justify-between gap-3 transition group"
            >
              <span className="text-xs text-slate-700 leading-snug">&ldquo;{prompt}&rdquo;</span>
              {copiedField === `prompt_${idx}` ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-400 group-hover:text-brand-600 shrink-0" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Collapsible Advanced Section (Claude, Cursor, OpenAPI Actions) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          onClick={() => setShowAdvanced((v) => !v)}
          className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50 transition"
        >
          <div className="flex items-center gap-2.5">
            <Key className="w-4 h-4 text-slate-500" />
            <div>
              <div className="text-xs font-bold text-slate-800">
                Other AI Apps &amp; API Key Setup (Optional)
              </div>
              <div className="text-[11px] text-slate-500">
                For Claude, Cursor, Codex, or Custom OpenAPI Actions
              </div>
            </div>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
          />
        </button>

        {showAdvanced && (
          <div className="px-6 pb-6 pt-2 border-t border-slate-100 space-y-4">
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">OpenAPI Schema URL</div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-slate-700 truncate">{openapiUrl}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => copyValue('openapi', openapiUrl)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1"
                  >
                    {copiedField === 'openapi' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy
                  </button>
                  <a
                    href={openapiUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600"
                    title="Open Schema"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">
                Bearer Token Authentication (for tools that use API keys instead of OAuth)
              </div>
              <p className="text-[11px] text-slate-500">
                Send header <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">Authorization: Bearer &lt;your-api-key&gt;</code> to <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">{mcpUrl}</code>.
              </p>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-slate-700 truncate">
                  Bearer {apiKey.slice(0, 12)}••••••••••••••••
                </span>
                <button
                  onClick={() => copyValue('apikey', apiKey)}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1 shrink-0"
                >
                  {copiedField === 'apikey' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  Copy API Key
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
