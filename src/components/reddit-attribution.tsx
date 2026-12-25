'use client';

import { useEffect } from 'react';
import { captureRedditClickId } from '@/lib/reddit-client';

/**
 * Captures `?rdt_cid=...` whenever a visitor lands from a Reddit ad.
 */
export function RedditAttribution() {
  useEffect(() => {
    captureRedditClickId();
  }, []);

  return null;
}
