'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Bot,
  CheckCircle2,
  Globe,
  Loader2,
  ShieldCheck,
  Sparkles,
  Users,
  Database,
  Settings,
  AlertCircle,
  MessageSquareText,
} from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import {
  getOrCreateUserWorkplace,
  getUserWebsitesFromFirestore,
  getUserWorkplacesFromFirestore,
} from '@/lib/firestore-service';
import { WebsiteConfig } from '@/lib/types';

function AuthorizeContent() {
  const searchParams = useSearchParams();
  const { user, loading, login, loginWithGoogle } = useAuth();

  const clientId = searchParams.get('client_id') || 'chatgpt';
  const redirectUri = searchParams.get('redirect_uri') || '';
  const state = searchParams.get('state') || '';
  const codeChallenge = searchParams.get('code_challenge') || '';
  const codeChallengeMethod = searchParams.get('code_challenge_method') || 'S256';
  const scope = searchParams.get('scope') || 'flowdexx:read flowdexx:write';
  const resource = searchParams.get('resource') || '';

  // Detect which AI app is requesting access so the consent screen shows the right name
  const appName = (() => {
    const lower = redirectUri.toLowerCase();
    if (lower.includes('claude.ai') || lower.includes('claude.com')) return 'Claude';
    if (lower.includes('chatgpt.com') || lower.includes('openai.com')) return 'ChatGPT';
    return 'AI Assistant';
  })();

  const [websites, setWebsites] = useState<WebsiteConfig[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
  const [loadingSites, setLoadingSites] = useState<boolean>(false);

  // Inline sign-in state (so OAuth query params are never lost)
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [approving, setApproving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadSites() {
      if (!user) return;
      setLoadingSites(true);
      setError(null);
      try {
        const primaryWp = await getOrCreateUserWorkplace(user.uid, user.email || '');
        const allWorkplaces = await getUserWorkplacesFromFirestore(user.uid, user.email || '');
        const wpIds = Array.from(
          new Set([primaryWp.id, ...allWorkplaces.map((w) => w.id)].filter(Boolean))
        );

        const siteLists = await Promise.all(
          wpIds.map((wpId) => getUserWebsitesFromFirestore(user.uid, wpId))
        );
        const flat = siteLists.flat();
        // Deduplicate by site id
        const uniqueMap = new Map<string, WebsiteConfig>();
        for (const s of flat) {
          if (s?.id) uniqueMap.set(s.id, s);
        }
        const uniqueSites = Array.from(uniqueMap.values());
        setWebsites(uniqueSites);
        if (uniqueSites.length > 0) {
          setSelectedSiteId(uniqueSites[0].id);
        }
      } catch (err: any) {
        console.error('[oauth/authorize] failed loading websites:', err);
        setError('Could not load your Flowdexx websites. Please refresh and try again.');
      } finally {
        setLoadingSites(false);
      }
    }

    loadSites();
  }, [user]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAuthLoading(true);
    try {
      await login(email.trim(), password);
    } catch (err: any) {
      setError(err?.message || 'Sign in failed. Please check your email and password.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setAuthLoading(true);
    try {
      await loginWithGoogle();
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setError(err?.message || 'Google sign-in failed.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleApprove = async () => {
    if (!user || !selectedSiteId) return;
    if (!redirectUri) {
      setError(`Missing redirect_uri from ${appName}. Please start the connection from ${appName} again.`);
      return;
    }

    setError(null);
    setApproving(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/oauth/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken,
          websiteId: selectedSiteId,
          clientId,
          redirectUri,
          state,
          codeChallenge,
          codeChallengeMethod,
          scope,
          resource,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.redirectUrl) {
        throw new Error(data.error || 'Could not authorize connection.');
      }
      window.location.href = data.redirectUrl;
    } catch (err: any) {
      setError(err?.message || 'Authorization failed.');
      setApproving(false);
    }
  };

  const handleCancel = () => {
    if (redirectUri) {
      try {
        const target = new URL(redirectUri);
        target.searchParams.set('error', 'access_denied');
        if (state) target.searchParams.set('state', state);
        window.location.href = target.toString();
        return;
      } catch {
        // fallback below
      }
    }
    window.location.href = '/dashboard/chatgpt';
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 font-sans">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-brand-600 animate-spin" />
          <p className="text-sm text-slate-500 font-medium">Checking your Flowdexx account...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6 font-sans">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-3xl shadow-xl overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-br from-brand-600 to-indigo-700 p-6 text-white text-center space-y-3">
          <div className="flex items-center justify-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-sm flex items-center justify-center border border-white/20">
              <Bot className="w-6 h-6 text-white" />
            </div>
            <span className="text-white/60 text-lg font-bold">⇄</span>
            <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-sm flex items-center justify-center border border-white/20">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">Connect Flowdexx to {appName}</h1>
            <p className="text-xs text-white/80 mt-1">
              Let {appName} securely work with your Flowdexx chatbot
            </p>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {!user ? (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 text-center">
                Sign in to your Flowdexx account to choose which website chatbot to connect.
              </p>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={authLoading}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition shadow-sm"
              >
                {authLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Continue with Google'}
              </button>

              <div className="flex items-center gap-3 text-[11px] text-slate-400">
                <div className="h-px bg-slate-200 flex-1" />
                <span>or with email</span>
                <div className="h-px bg-slate-200 flex-1" />
              </div>

              <form onSubmit={handleSignIn} className="space-y-3">
                <input
                  type="email"
                  required
                  placeholder="Work email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-brand-600 focus:bg-white"
                />
                <input
                  type="password"
                  required
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-brand-600 focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition shadow-sm disabled:opacity-60"
                >
                  {authLoading ? 'Signing in...' : 'Sign In & Continue'}
                </button>
              </form>
            </div>
          ) : (
            <>
              {/* Account badge */}
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <span className="text-slate-500">Signed in as</span>
                <span className="font-semibold text-slate-800 truncate max-w-[220px]">
                  {user.email}
                </span>
              </div>

              {/* Website picker */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 block">
                  Choose which website to connect
                </label>
                {loadingSites ? (
                  <div className="p-4 rounded-xl border border-slate-200 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                    Loading your websites...
                  </div>
                ) : websites.length === 0 ? (
                  <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs">
                    You haven&apos;t set up a website in Flowdexx yet. Finish onboarding in your dashboard first, then reconnect.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {websites.map((site) => {
                      const active = site.id === selectedSiteId;
                      return (
                        <button
                          key={site.id}
                          type="button"
                          onClick={() => setSelectedSiteId(site.id)}
                          className={`w-full p-3 rounded-xl border text-left flex items-center justify-between transition ${
                            active
                              ? 'border-brand-500 bg-brand-50/70 ring-2 ring-brand-500/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-brand-100 text-brand-600 flex items-center justify-center shrink-0">
                              <Globe className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800 truncate">
                                {site.name}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {site.domain}
                              </div>
                            </div>
                          </div>
                          {active && <CheckCircle2 className="w-4 h-4 text-brand-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Plain-English permissions */}
              <div className="space-y-2.5 bg-slate-50 border border-slate-200 rounded-2xl p-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  {appName} will be able to:
                </div>
                <ul className="space-y-2 text-xs text-slate-700">
                  <li className="flex items-center gap-2">
                    <Users className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                    View your captured leads
                  </li>
                  <li className="flex items-center gap-2">
                    <MessageSquareText className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                    Read recent visitor conversations
                  </li>
                  <li className="flex items-center gap-2">
                    <Database className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                    Search and add website knowledge &amp; FAQs
                  </li>
                  <li className="flex items-center gap-2">
                    <Settings className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                    Update your chatbot settings (name, greeting, colors)
                  </li>
                </ul>
              </div>

              {/* Action buttons */}
              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={approving}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApprove}
                  disabled={approving || !selectedSiteId || websites.length === 0}
                  className="flex-1 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition shadow-sm disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {approving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Connecting...
                    </>
                  ) : (
                    `Allow ${appName}`
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function OAuthAuthorizePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 font-sans">
          <Loader2 className="w-7 h-7 text-brand-600 animate-spin" />
        </div>
      }
    >
      <AuthorizeContent />
    </Suspense>
  );
}
