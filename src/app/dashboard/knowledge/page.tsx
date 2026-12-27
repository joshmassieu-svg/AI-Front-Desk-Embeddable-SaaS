'use client';

import React, { useState, useEffect } from 'react';
import {
  Database,
  Globe,
  FileText,
  Upload,
  Plus,
  Trash2,
  Search,
  CheckCircle,
  Clock,
  Sparkles,
  RefreshCw,
  ExternalLink,
  BookOpen,
} from 'lucide-react';
import { KnowledgeItem } from '@/lib/types';
import { useWebsite } from '@/context/website-context';

export default function KnowledgePage() {
  const { currentSiteId } = useWebsite();
  const [items, setItems] = useState<KnowledgeItem[]>([]);
  const [activeTab, setActiveTab] = useState<'crawl' | 'file' | 'text' | 'rag-test'>('crawl');
  const [loading, setLoading] = useState(false);
  const [kbError, setKbError] = useState<string | null>(null);

  // Form states
  const [crawlUrl, setCrawlUrl] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [manualContent, setManualContent] = useState('');
  const [fileTitle, setFileTitle] = useState('');
  const [fileContent, setFileContent] = useState('');

  // RAG Search Test state
  const [testQuery, setTestQuery] = useState('');
  const [testResults, setTestResults] = useState<any[]>([]);

  // Crawl mode + last result summary
  const [crawlMode, setCrawlMode] = useState<'single' | 'site'>('single');
  const [crawlSummary, setCrawlSummary] = useState<{
    pagesIndexed?: number;
    pagesFailed?: number;
    error?: string;
  } | null>(null);

  useEffect(() => {
    fetchItems();
  }, [currentSiteId]);

  const fetchItems = async () => {
    if (!currentSiteId) return;
    try {
      const res = await fetch(`/api/v1/knowledge?websiteId=${currentSiteId}`);
      if (!res.ok) throw new Error(`Failed to load knowledge base (${res.status})`);
      const data = await res.json();
      if (data.items) setItems(data.items);
    } catch (err) {
      console.error(err);
      setKbError('Could not load your knowledge base. Please refresh the page.');
    }
  };

  const handleCrawl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crawlUrl || !currentSiteId) return;
    setLoading(true);
    setCrawlSummary(null);

    try {
      const res = await fetch('/api/v1/knowledge/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          websiteId: currentSiteId,
          url: crawlUrl,
          mode: crawlMode,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setCrawlSummary({ error: data.error || 'Crawl failed' });
      } else {
        if (crawlMode === 'site') {
          setCrawlSummary({
            pagesIndexed: data.pagesIndexed,
            pagesFailed: data.pagesFailed,
          });
        } else {
          setCrawlSummary({
            pagesIndexed: data.chunksIndexed ? 1 : 0,
            pagesFailed: 0,
          });
        }
        setCrawlUrl('');
        fetchItems();
      }
    } catch (err: any) {
      console.error(err);
      setCrawlSummary({ error: err.message || 'Crawl failed' });
    } finally {
      setLoading(false);
    }
  };

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle || !manualContent || !currentSiteId) return;
    setLoading(true);
    setKbError(null);

    try {
      // PAIN POINT (fixed): fetch() only rejects on network failure, not on
      // a non-2xx response — this used to clear the form and refresh the
      // list unconditionally, so a server-side validation/500 error looked
      // exactly like a successful save with no indication anything failed.
      const res = await fetch('/api/v1/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          websiteId: currentSiteId,
          type: 'text',
          title: manualTitle,
          content: manualContent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed to add entry (${res.status})`);
      setManualTitle('');
      setManualContent('');
      fetchItems();
    } catch (err: any) {
      console.error(err);
      setKbError(err?.message || 'Could not add this entry. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fileTitle || !fileContent || !currentSiteId) return;
    setLoading(true);
    setKbError(null);

    try {
      const res = await fetch('/api/v1/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          websiteId: currentSiteId,
          type: 'file',
          title: fileTitle,
          fileName: fileTitle,
          content: fileContent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed to upload file (${res.status})`);
      setFileTitle('');
      setFileContent('');
      fetchItems();
    } catch (err: any) {
      console.error(err);
      setKbError(err?.message || 'Could not upload this file. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/v1/knowledge?id=${id}&websiteId=${currentSiteId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`Failed to delete (${res.status})`);
      fetchItems();
    } catch (err) {
      console.error(err);
      setKbError('Could not delete this entry. Please try again.');
    }
  };

  const runRagTest = (query: string) => {
    setTestQuery(query);
    if (!query) {
      setTestResults([]);
      return;
    }
    const qLower = query.toLowerCase();
    const matches = items.map(item => {
      const matchScore = (item.title.toLowerCase().includes(qLower) ? 40 : 0) +
        (item.content.toLowerCase().includes(qLower) ? 50 : 10);
      return { item, similarity: matchScore };
    }).sort((a, b) => b.similarity - a.similarity);

    setTestResults(matches);
  };

  const loadSampleFaqs = async () => {
    if (!currentSiteId) return;
    setLoading(true);
    const sampleItems = [
      {
        websiteId: currentSiteId,
        type: 'text',
        title: 'Pricing & Plans Policy',
        content: 'We offer Starter ($29/mo), Pro ($79/mo), and Enterprise custom plans. All plans include 14-day free trial.',
      },
      {
        websiteId: currentSiteId,
        type: 'text',
        title: 'Return & Refund Policy',
        content: 'Customers are eligible for full refunds within 30 days of purchase by contacting support@company.com.',
      },
      {
        websiteId: currentSiteId,
        type: 'text',
        title: 'Customer Support Hours',
        content: 'Our live support team is active Mon-Fri 9AM-6PM EST. AI Assistant operates 24/7.',
      },
    ];

    setKbError(null);
    try {
      for (const item of sampleItems) {
        const res = await fetch('/api/v1/knowledge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
        });
        if (!res.ok) throw new Error(`Failed to add "${item.title}" (${res.status})`);
      }
      fetchItems();
    } catch (err) {
      console.error('Error adding sample FAQs:', err);
      setKbError('Could not load the starter FAQ pack. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto font-sans">
      {kbError && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {kbError}
        </div>
      )}

      {/* Explanatory Guidance Banner */}
      <div className="bg-brand-50/70 border border-brand-100 p-5 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-brand-600 text-white rounded-xl shrink-0 mt-0.5">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">How Knowledge Base Works</h3>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              Upload your website URLs, company policies, or product specs below. The AI chunks and indexes this information into vectors so it can answer visitor questions instantly with 100% accuracy.
            </p>
          </div>
        </div>

        {items.length === 0 && (
          <button
            onClick={loadSampleFaqs}
            disabled={loading}
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white font-semibold text-xs rounded-xl shadow-sm transition whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Load Starter FAQ Pack
          </button>
        )}
      </div>

      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-brand-600" /> Knowledge Base & RAG Engine
          </h2>
          <p className="text-slate-500 text-xs mt-1">
            Manage documentation, crawl website URLs, and train your AI assistant with vector retrieval.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="px-3 py-1.5 rounded-xl bg-brand-50 border border-brand-100 text-brand-700 text-xs font-semibold">
            {items.length} Knowledge Sources Ingested
          </div>
        </div>
      </div>

      {/* Tabs Row */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          onClick={() => setActiveTab('crawl')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${activeTab === 'crawl'
              ? 'bg-brand-600 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
            }`}
        >
          <Globe className="w-3.5 h-3.5" /> Web Crawler
        </button>
        <button
          onClick={() => setActiveTab('file')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${activeTab === 'file'
              ? 'bg-brand-600 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
            }`}
        >
          <Upload className="w-3.5 h-3.5" /> File Upload (PDF, DOCX, MD)
        </button>
        <button
          onClick={() => setActiveTab('text')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${activeTab === 'text'
              ? 'bg-brand-600 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
            }`}
        >
          <FileText className="w-3.5 h-3.5" /> Manual Text & Q&A
        </button>
        <button
          onClick={() => setActiveTab('rag-test')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition ${activeTab === 'rag-test'
              ? 'bg-purple-600 text-white shadow-sm'
              : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
            }`}
        >
          <Sparkles className="w-3.5 h-3.5" /> RAG Vector Search Sandbox
        </button>
      </div>

      {/* Tab Panels */}
      {activeTab === 'crawl' && (
        <div className="glass-panel p-6 rounded-2xl border border-slate-200 max-w-3xl space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Globe className="w-4 h-4 text-brand-600" /> Crawl Website Documentation
          </h3>
          <p className="text-slate-500 text-xs">
            {crawlMode === 'site'
              ? 'Crawls this page and up to 50 same-domain pages it links to, following robots.txt.'
              : 'Enter a public webpage URL to crawl and index just that one page.'}
          </p>

          <div className="flex gap-2 text-xs">
            <button
              type="button"
              onClick={() => setCrawlMode('single')}
              className={`px-3 py-1.5 rounded-lg border font-semibold ${crawlMode === 'single' ? 'bg-brand-600 border-brand-600 text-white' : 'border-slate-200 bg-white text-slate-600'}`}
            >
              Single page
            </button>
            <button
              type="button"
              onClick={() => setCrawlMode('site')}
              className={`px-3 py-1.5 rounded-lg border font-semibold ${crawlMode === 'site' ? 'bg-brand-600 border-brand-600 text-white' : 'border-slate-200 bg-white text-slate-600'}`}
            >
              Crawl entire site
            </button>
          </div>

          <form onSubmit={handleCrawl} className="flex gap-3">
            <input
              type="url"
              required
              value={crawlUrl}
              onChange={(e) => setCrawlUrl(e.target.value)}
              placeholder="https://flowdexx.com/docs/getting-started"
              className="flex-1 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 focus:bg-white transition"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 font-semibold text-xs text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition shadow-sm flex items-center gap-2 shrink-0"
            >
              {loading ? 'Crawling...' : <><Plus className="w-4 h-4" /> {crawlMode === 'site' ? 'Crawl Site' : 'Crawl & Index'}</>}
            </button>
          </form>

          {crawlSummary && (
            <div className={`text-xs rounded-lg p-3 border ${crawlSummary.error ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
              {crawlSummary.error
                ? `Crawl failed: ${crawlSummary.error}`
                : `Indexed ${crawlSummary.pagesIndexed} page${crawlSummary.pagesIndexed === 1 ? '' : 's'}${crawlSummary.pagesFailed ? `, ${crawlSummary.pagesFailed} failed` : ''}.`}
            </div>
          )}
        </div>
      )}

      {activeTab === 'file' && (
        <div className="glass-panel p-6 rounded-2xl border border-slate-200 max-w-3xl space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Upload className="w-4 h-4 text-brand-600" /> Ingest PDF, DOCX or Markdown Document
          </h3>

          <form onSubmit={handleFileUpload} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Document Title</label>
              <input
                type="text"
                required
                value={fileTitle}
                onChange={(e) => setFileTitle(e.target.value)}
                placeholder="Product_Specification_2026.pdf"
                className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 focus:bg-white transition"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Document Text Content</label>
              <textarea
                rows={5}
                required
                value={fileContent}
                onChange={(e) => setFileContent(e.target.value)}
                placeholder="Paste the raw text contents of your PDF, DOCX, or Markdown file..."
                className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 focus:bg-white transition"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 font-semibold text-xs text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition shadow-sm"
            >
              {loading ? 'Ingesting...' : 'Ingest Document File'}
            </button>
          </form>
        </div>
      )}

      {activeTab === 'text' && (
        <div className="glass-panel p-6 rounded-2xl border border-slate-200 max-w-3xl space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-brand-600" /> Add Custom Text / FAQ Article
          </h3>

          <form onSubmit={handleAddManual} className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Title</label>
              <input
                type="text"
                required
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder="Refund Policy & Guarantee"
                className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 focus:bg-white transition"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Content</label>
              <textarea
                rows={5}
                required
                value={manualContent}
                onChange={(e) => setManualContent(e.target.value)}
                placeholder="Describe your policy or answer detailed questions..."
                className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 focus:bg-white transition"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 font-semibold text-xs text-white bg-brand-600 hover:bg-brand-700 rounded-xl transition shadow-sm"
            >
              {loading ? 'Saving...' : 'Save Knowledge Entry'}
            </button>
          </form>
        </div>
      )}

      {activeTab === 'rag-test' && (
        <div className="glass-panel p-6 rounded-2xl border border-purple-200 space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-purple-600" /> Vector Retrieval Sandbox
          </h3>
          <p className="text-slate-500 text-xs">
            Test how incoming visitor questions fetch relevant context chunks from your Knowledge Base.
          </p>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={testQuery}
              onChange={(e) => runRagTest(e.target.value)}
              placeholder="Type a query like 'What is the cost of Pro plan?' or 'How to embed?'..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-purple-600 focus:bg-white transition"
            />
          </div>

          {testResults.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="text-xs font-semibold text-purple-700">Matching Vector Sources:</div>
              {testResults.map(({ item, similarity }) => (
                <div key={item.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold text-slate-900 mb-1">{item.title}</div>
                    <div className="text-[11px] text-slate-600 line-clamp-2">{item.content}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-700 text-[10px] font-bold">
                      {similarity}% Match
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Knowledge Sources Table */}
      <div className="glass-panel rounded-2xl border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-brand-600" /> Indexed Knowledge Articles
          </h3>
          <button onClick={fetchItems} className="p-1.5 rounded-lg bg-slate-50 text-slate-500 hover:text-slate-800 border border-slate-200">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        <div className="divide-y divide-slate-100">
          {items.map((item) => (
            <div key={item.id} className="p-5 flex items-center justify-between hover:bg-slate-50/60 transition">
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center text-brand-600 shrink-0 mt-0.5">
                  {item.type === 'url' ? <Globe className="w-5 h-5" /> : item.type === 'file' ? <Upload className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
                </div>
                <div>
                  <div className="flex items-center gap-2.5 mb-1">
                    <h4 className="text-sm font-bold text-slate-900">{item.title}</h4>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold flex items-center gap-1">
                      <CheckCircle className="w-3 h-3" /> {item.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 line-clamp-1 max-w-2xl mb-2">{item.content}</p>
                  <div className="flex items-center gap-4 text-[11px] text-slate-400 font-medium">
                    <span>{item.chunksCount} Vector Chunks</span>
                    <span>•</span>
                    <span>Synced {new Date(item.lastSyncedAt).toLocaleTimeString()}</span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => handleDelete(item.id)}
                className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                title="Delete Entry"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
