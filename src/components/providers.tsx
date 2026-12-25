'use client';

import React from 'react';
import { AuthProvider } from '@/context/auth-context';
import { RedditAttribution } from '@/components/reddit-attribution';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <RedditAttribution />
      {children}
    </AuthProvider>
  );
}
