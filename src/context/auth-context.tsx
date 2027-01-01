'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  UserCredential,
  onIdTokenChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCustomToken,
  getAdditionalUserInfo,
} from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { trackRedditSignUp } from '@/lib/reddit-client';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, pass: string) => Promise<UserCredential>;
  signup: (email: string, pass: string) => Promise<UserCredential>;
  loginWithGoogle: () => Promise<UserCredential>;
  sendMagicLink: (
    email: string,
    mode?: 'login' | 'signup',
    redirect?: string
  ) => Promise<void>;
  completeMagicLink: (
    customToken: string,
    isNewUser: boolean
  ) => Promise<UserCredential>;
  verifyMagicCode: (
    email: string,
    code: string
  ) => Promise<{ isNewUser: boolean; onboarded: boolean; redirect: string | null }>;
  logout: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  /** Re-POST the current ID token to /api/auth/session to refresh cookies. */
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * POST the user's current ID token to /api/auth/session.
 * The server verifies it and (re)sets __session + __onboarded cookies.
 * Fire-and-forget safe — errors are logged but never surface to the UI.
 */
async function syncSessionCookie(user: User): Promise<void> {
  // Never wait forever: give up after 8s and retry once.
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      });
      if (res.ok) return;
    } catch (err) {
      console.error('[auth] Failed to sync session cookie:', err);
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Tell the server to push this user to HubSpot. Fire-and-forget: a CRM
 * problem must never block or slow down sign-up.
 */
async function notifyHubSpot(user: User, event: 'signup' | 'onboarded'): Promise<void> {
  try {
    const idToken = await user.getIdToken();
    await fetch('/api/hubspot/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, event }),
    });
  } catch (err) {
    console.warn('[auth] HubSpot sync failed (non-fatal):', err);
  }
}

export { notifyHubSpot };

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    // onIdTokenChanged fires on login, logout, AND every time Firebase
    // silently refreshes the ID token (~every 1 hour). This keeps the
    // __session cookie alive as long as the user stays logged in.
    const unsubscribe = onIdTokenChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setLoading(false);

      if (currentUser) {
        // Sync cookie whenever the token is issued or refreshed.
        await syncSessionCookie(currentUser);
      }
    });

    return () => unsubscribe();
  }, []);

  const login = async (email: string, pass: string) => {
    const cred = await signInWithEmailAndPassword(auth, email, pass);
    // Establish the __session/__onboarded cookies BEFORE returning control
    // to the caller. Callers (login/signup pages) navigate to /dashboard
    // right after this resolves, and the middleware there checks those
    // cookies synchronously — if we relied solely on the onIdTokenChanged
    // listener to set them, there'd be a race where the redirect happens
    // before the cookie POST lands, bouncing the user back to /login.
    await syncSessionCookie(cred.user);
    return cred;
  };

  const signup = async (email: string, pass: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    await syncSessionCookie(cred.user);
    void notifyHubSpot(cred.user, 'signup');
    void trackRedditSignUp(cred.user);
    return cred;
  };

  const loginWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    const cred = await signInWithPopup(auth, provider);
    await syncSessionCookie(cred.user);
    // Only a first-time Google login counts as a new sign-up.
    if (getAdditionalUserInfo(cred)?.isNewUser) {
      void notifyHubSpot(cred.user, 'signup');
      void trackRedditSignUp(cred.user);
    }
    return cred;
  };

  const sendMagicLink = async (
    email: string,
    mode: 'login' | 'signup' = 'login',
    redirect?: string
  ) => {
    const res = await fetch('/api/auth/magic-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, mode, redirect }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'Could not send magic link. Please try again.');
    }
  };

  const completeMagicLink = async (customToken: string, isNewUser: boolean) => {
    const cred = await signInWithCustomToken(auth, customToken);
    await syncSessionCookie(cred.user);
    if (isNewUser) {
      void notifyHubSpot(cred.user, 'signup');
      void trackRedditSignUp(cred.user);
    }
    return cred;
  };

  const verifyMagicCode = async (email: string, code: string) => {
    const res = await fetch('/api/auth/magic-link/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.customToken) {
      throw new Error(data?.error || 'Could not verify code. Please try again.');
    }

    await completeMagicLink(data.customToken, !!data.isNewUser);
    return {
      isNewUser: !!data.isNewUser,
      onboarded: !!data.onboarded,
      redirect: typeof data.redirect === 'string' ? data.redirect : null,
    };
  };

  const logout = async () => {
    await firebaseSignOut(auth);
    // Clear the middleware cookies so the next /dashboard request is
    // immediately redirected to /login without a stale __session cookie.
    try {
      await fetch('/api/auth/session', { method: 'DELETE' });
    } catch (err) {
      console.error('[auth] Failed to clear session cookie on logout:', err);
    }
  };

  const resetPassword = (email: string) => {
    return sendPasswordResetEmail(auth, email);
  };

  const refreshSession = async () => {
    if (user) await syncSessionCookie(user);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        signup,
        loginWithGoogle,
        sendMagicLink,
        completeMagicLink,
        verifyMagicCode,
        logout,
        resetPassword,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

