'use client';

import React, { useEffect, useRef, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import {
  Bot,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Mail,
  Sparkles,
} from 'lucide-react';

type VerifyStatus = 'verifying' | 'success' | 'error';

function MagicLinkVerifyContent() {
  const searchParams = useSearchParams();
  const token = searchParams?.get('token') || '';
  const { completeMagicLink } = useAuth();

  const [status, setStatus] = useState<VerifyStatus>('verifying');
  const [error, setError] = useState<string | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [isNewAccount, setIsNewAccount] = useState(false);

  // Prevent React StrictMode double-invoke from consuming the single-use token twice
  const attemptedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setError('This magic link is missing its security token. Please request a new link.');
      return;
    }

    if (attemptedTokenRef.current === token) return;
    attemptedTokenRef.current = token;

    let cancelled = false;

    async function verify() {
      try {
        const res = await fetch('/api/auth/magic-link/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok || !data?.customToken) {
          if (!cancelled) {
            setStatus('error');
            setError(
              data?.error || 'This magic link is invalid or has expired. Please request a new one.'
            );
          }
          return;
        }

        await completeMagicLink(data.customToken, !!data.isNewUser);

        if (cancelled) return;

        setSignedInEmail(data.email || null);
        setIsNewAccount(!!data.isNewUser);
        setStatus('success');

        const safeRedirect =
          typeof data.redirect === 'string' &&
          data.redirect.startsWith('/') &&
          !data.redirect.startsWith('//')
            ? data.redirect
            : null;

        let destination = '/dashboard/overview';
        if (safeRedirect && safeRedirect.startsWith('/join')) {
          destination = safeRedirect;
        } else if (data.isNewUser || !data.onboarded) {
          destination = '/onboarding';
        } else if (safeRedirect) {
          destination = safeRedirect;
        }

        // Brief pause so the user sees the confirmation before navigating
        setTimeout(() => {
          window.location.assign(destination);
        }, 500);
      } catch (err: any) {
        console.error('[magic-link] Verification failed:', err);
        if (!cancelled) {
          setStatus('error');
          setError(
            err?.message || 'We could not sign you in with this link. Please request a fresh one.'
          );
        }
      }
    }

    void verify();

    return () => {
      cancelled = true;
    };
  }, [token, completeMagicLink]);

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col justify-center items-center px-4 relative overflow-hidden">
      {/* Light yellow and light pink ambient glows */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[400px] bg-[#fef08a]/40 blur-[130px] pointer-events-none rounded-full" />
      <div className="absolute bottom-10 right-10 w-[400px] h-[400px] bg-[#fbcfe8]/45 blur-[120px] pointer-events-none rounded-full" />

      {/* Brand Header */}
      <div className="mb-8 text-center z-10">
        <Link href="/" className="inline-flex items-center gap-3 group">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-pink-400 to-amber-300 flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
            <Bot className="w-7 h-7 text-slate-900" />
          </div>
          <span className="font-extrabold text-2xl tracking-tight text-slate-950">
            Flowdexx <span className="text-pink-500 font-medium">AI Platform</span>
          </span>
        </Link>
      </div>

      {/* Status Card */}
      <div className="w-full max-w-md bg-white border border-pink-100/80 rounded-3xl p-8 shadow-[0_20px_60px_rgba(244,114,182,0.1)] backdrop-blur-xl z-10 text-center">
        {status === 'verifying' && (
          <div className="py-6 space-y-4">
            <div className="w-16 h-16 bg-pink-50 border border-pink-100 rounded-2xl flex items-center justify-center mx-auto">
              <Loader2 className="w-8 h-8 text-pink-500 animate-spin" />
            </div>
            <h1 className="text-xl font-bold text-slate-950 tracking-tight">
              Signing you in...
            </h1>
            <p className="text-sm text-slate-500 leading-relaxed">
              Verifying your magic link securely. This only takes a second.
            </p>
          </div>
        )}

        {status === 'success' && (
          <div className="py-6 space-y-4">
            <div className="w-16 h-16 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-center mx-auto text-emerald-500">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-semibold text-amber-800">
              <Sparkles className="w-3.5 h-3.5 text-pink-500" />
              {isNewAccount ? 'Account created' : 'Welcome back'}
            </div>
            <h1 className="text-xl font-bold text-slate-950 tracking-tight">
              You&apos;re signed in!
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {signedInEmail ? (
                <>
                  Signed in as <span className="font-semibold text-slate-900">{signedInEmail}</span>.{' '}
                </>
              ) : null}
              Taking you to {isNewAccount ? 'your workspace setup' : 'your dashboard'}...
            </p>
          </div>
        )}

        {status === 'error' && (
          <div className="py-4 space-y-5">
            <div className="w-16 h-16 bg-pink-50 border border-pink-200 rounded-2xl flex items-center justify-center mx-auto text-pink-500">
              <AlertCircle className="w-9 h-9" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-950 tracking-tight">
                Magic link couldn&apos;t be used
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed mt-2">
                {error}
              </p>
            </div>
            <div className="pt-2 flex flex-col gap-3">
              <Link
                href="/login?method=magic"
                className="w-full py-3.5 px-4 bg-gradient-to-r from-pink-500 via-rose-400 to-amber-400 hover:from-pink-600 hover:to-amber-500 text-white font-semibold rounded-xl shadow-[0_8px_25px_rgba(244,114,182,0.3)] transition flex items-center justify-center gap-2 text-sm"
              >
                <Mail className="w-4 h-4" />
                Send a new magic link
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/login"
                className="w-full py-3 px-4 bg-slate-50 hover:bg-pink-50/50 border border-slate-200 rounded-xl text-slate-700 text-sm font-semibold transition"
              >
                Back to Log in
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function MagicLinkPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-white flex items-center justify-center">
          <Loader2 className="w-7 h-7 text-pink-500 animate-spin" />
        </div>
      }
    >
      <MagicLinkVerifyContent />
    </Suspense>
  );
}
