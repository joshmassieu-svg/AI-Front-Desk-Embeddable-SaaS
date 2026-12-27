import { firebaseDb } from './firebase-admin';
import { SubscriptionPlanId, WebsiteConfig } from './types';

export interface PlanLimits {
  id: SubscriptionPlanId;
  name: string;
  monthlyConversations: number;
  maxKnowledgeSources: number;
  maxWebsites: number;
  removeBranding: boolean;
  crmIntegrations: boolean;
  maxTeamMembers: number; // -1 = unlimited
}

export const PLAN_LIMITS: Record<SubscriptionPlanId, PlanLimits> = {
  free: {
    id: 'free',
    name: 'Free',
    monthlyConversations: 100,
    maxKnowledgeSources: 10,
    maxWebsites: 1,
    removeBranding: false,
    crmIntegrations: false,
    maxTeamMembers: 1,
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    monthlyConversations: 1000,
    maxKnowledgeSources: 50,
    maxWebsites: 1,
    removeBranding: true,
    crmIntegrations: false,
    maxTeamMembers: 1,
  },
  growth: {
    id: 'growth',
    name: 'Growth',
    monthlyConversations: 5000,
    maxKnowledgeSources: 250,
    maxWebsites: 3,
    removeBranding: true,
    crmIntegrations: true,
    maxTeamMembers: 5,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    monthlyConversations: 25000,
    maxKnowledgeSources: 1000,
    maxWebsites: 10,
    removeBranding: true,
    crmIntegrations: true,
    maxTeamMembers: -1,
  },
};

export function getPlanLimits(plan?: string | null): PlanLimits {
  if (plan === 'starter' || plan === 'growth' || plan === 'pro') {
    return PLAN_LIMITS[plan];
  }
  return PLAN_LIMITS.free;
}

/**
 * Look up the active subscription plan for a website's owning workplace.
 * Uses Admin SDK when available and falls back to the client Firestore SDK.
 */
export async function getWebsitePlanLimitsAsync(website: WebsiteConfig): Promise<PlanLimits> {
  const workplaceId = website.workplaceId || website.id;
  if (!workplaceId) return PLAN_LIMITS.free;

  try {
    if (firebaseDb) {
      const snap = await firebaseDb.doc(`workplaces/${workplaceId}`).get();
      if (snap.exists) {
        const data = snap.data() as any;
        return getPlanLimits(data?.plan);
      }
    }
  } catch (err) {
    console.warn('[plans] Admin SDK plan lookup failed:', err);
  }

  try {
    const { doc, getDoc } = await import('firebase/firestore');
    const { db: clientFirestore } = await import('./firebase');
    const snap = await getDoc(doc(clientFirestore, 'workplaces', workplaceId));
    if (snap.exists()) {
      const data = snap.data() as any;
      return getPlanLimits(data?.plan);
    }
  } catch (err) {
    console.warn('[plans] Client SDK plan lookup failed:', err);
  }

  return PLAN_LIMITS.free;
}

/**
 * Count how many conversations were created in the current calendar month (UTC).
 */
export function countMonthlyConversations(conversations: { createdAt?: string }[]): number {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();

  return conversations.filter((c) => {
    if (!c.createdAt) return false;
    const d = new Date(c.createdAt);
    return !Number.isNaN(d.getTime()) && d.getUTCFullYear() === year && d.getUTCMonth() === month;
  }).length;
}
