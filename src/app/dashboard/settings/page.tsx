'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Settings,
  CreditCard,
  Shield,
  Globe,
  Bell,
  Save,
  Check,
  Send,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { useWebsite } from '@/context/website-context';

export default function SettingsPage() {
  const { currentSite, currentSiteId, updateWebsite } = useWebsite();

  const [siteName, setSiteName] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [slackWebhookUrl, setSlackWebhookUrl] = useState('');
  const [leadAlertsEnabled, setLeadAlertsEnabled] = useState(true);
  const [handoffAlertsEnabled, setHandoffAlertsEnabled] = useState(true);
  const [rateLimitPerMin, setRateLimitPerMin] = useState(60);

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [testingAlert, setTestingAlert] = useState(false);
  const [testAlertStatus, setTestAlertStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (!currentSite) return;
    setSiteName(currentSite.name || '');
    setSupportEmail(currentSite.supportEmail || '');
    setSlackWebhookUrl(currentSite.slackWebhookUrl || '');
    setLeadAlertsEnabled(currentSite.leadAlertsEnabled !== false);
    setHandoffAlertsEnabled(currentSite.handoffAlertsEnabled !== false);
    setRateLimitPerMin(currentSite.rateLimitPerMin || 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSite?.id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSiteId) return;
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      await updateWebsite({
        name: siteName.trim() || currentSite?.name || 'My Website',
        supportEmail: supportEmail.trim(),
        slackWebhookUrl: slackWebhookUrl.trim(),
        leadAlertsEnabled,
        handoffAlertsEnabled,
        rateLimitPerMin: Math.max(5, Math.min(Number(rateLimitPerMin) || 60, 600)),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      setSaveError(err?.message || 'Could not save settings. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestAlert = async () => {
    if (!currentSiteId) return;
    setTestingAlert(true);
    setTestAlertStatus(null);
    try {
      const res = await fetch('/api/v1/notifications/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          websiteId: currentSiteId,
          supportEmail: supportEmail.trim(),
          slackWebhookUrl: slackWebhookUrl.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send test alert.');

      const parts: string[] = [];
      let anyOk = false;
      if (data.result?.slack) {
        if (data.result.slack.ok) {
          parts.push('Slack: sent!');
          anyOk = true;
        } else {
          parts.push(`Slack: ${data.result.slack.error}`);
        }
      }
      if (data.result?.email) {
        if (data.result.email.ok) {
          parts.push('Email: sent!');
          anyOk = true;
        } else {
          parts.push(`Email: ${data.result.email.error}`);
        }
      }

      setTestAlertStatus({
        ok: anyOk,
        message: parts.join(' • ') || 'Alert test finished.',
      });
    } catch (err: any) {
      setTestAlertStatus({
        ok: false,
        message: err?.message || 'Test alert failed.',
      });
    } finally {
      setTestingAlert(false);
    }
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto font-sans pb-12">
      <div>
        <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Settings className="w-5 h-5 text-brand-600" /> Account &amp; Workspace Settings
        </h2>
        <p className="text-slate-500 text-xs mt-1">
          Configure instant Slack &amp; email alerts, spam protection, and workspace preferences.
        </p>
      </div>

      {/* Subscription Billing Quick Link Banner */}
      <div className="glass-panel p-6 rounded-2xl border border-brand-200 bg-gradient-to-r from-brand-50/50 via-white to-purple-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3.5">
          <div className="p-3 rounded-xl bg-brand-600 text-white shadow-sm shrink-0">
            <CreditCard className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Subscription Plans &amp; Quota Limits</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Upgrade your plan to unlock higher monthly chat limits, remove Flowdexx branding, and add team seats.
            </p>
          </div>
        </div>
        <Link
          href="/dashboard/billing"
          className="px-4 py-2.5 bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold rounded-xl transition shadow-sm shrink-0 text-center"
        >
          View Plans &amp; Billing →
        </Link>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Workspace Identity */}
        <div className="glass-panel p-6 rounded-2xl border border-slate-200 bg-white space-y-4">
          <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
            <Globe className="w-4 h-4 text-brand-600" /> Active Website Profile
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">Website Name</label>
              <input
                type="text"
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                placeholder="e.g. Acme Store"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 focus:bg-white transition"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">Connected Domain</label>
              <input
                type="text"
                readOnly
                value={currentSite?.domain || 'Not set'}
                className="w-full px-3.5 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs text-slate-500 cursor-not-allowed"
              />
            </div>
          </div>
        </div>

        {/* Instant Lead & Human Handoff Alerts */}
        <div className="glass-panel p-6 rounded-2xl border border-slate-200 bg-white space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Bell className="w-4 h-4 text-purple-600" /> Instant Slack &amp; Email Alerts
            </h3>
            <button
              type="button"
              onClick={handleTestAlert}
              disabled={testingAlert || (!supportEmail.trim() && !slackWebhookUrl.trim())}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-brand-50 hover:text-brand-700 border border-slate-200 text-xs font-semibold text-slate-700 transition flex items-center gap-1.5 self-start sm:self-auto disabled:opacity-50"
            >
              {testingAlert ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Send Test Alert
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Support / Alert Email
              </label>
              <input
                type="email"
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                placeholder="you@yourcompany.com"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 focus:bg-white transition"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Receives instant emails when a visitor leaves contact info or asks for a human.
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Slack Incoming Webhook URL (Optional)
              </label>
              <input
                type="url"
                value={slackWebhookUrl}
                onChange={(e) => setSlackWebhookUrl(e.target.value)}
                placeholder="https://hooks.slack.com/services/..."
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 focus:bg-white transition"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Posts new leads and live support requests straight into your Slack channel.
              </p>
            </div>
          </div>

          {testAlertStatus && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                testAlertStatus.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
            >
              {testAlertStatus.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{testAlertStatus.message}</span>
            </div>
          )}

          <div className="space-y-3 pt-1">
            <label className="flex items-center justify-between p-3 rounded-xl border border-slate-100 hover:bg-slate-50 transition cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-slate-800">Instant New Lead Alerts</div>
                <div className="text-[11px] text-slate-500">
                  Notify your email / Slack the moment a visitor submits the lead capture form.
                </div>
              </div>
              <input
                type="checkbox"
                checked={leadAlertsEnabled}
                onChange={(e) => setLeadAlertsEnabled(e.target.checked)}
                className="w-4 h-4 text-brand-600 rounded focus:ring-brand-500"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-xl border border-slate-100 hover:bg-slate-50 transition cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-slate-800">Human Support Request Alerts</div>
                <div className="text-[11px] text-slate-500">
                  Notify your team immediately when a visitor asks to speak with a real person.
                </div>
              </div>
              <input
                type="checkbox"
                checked={handoffAlertsEnabled}
                onChange={(e) => setHandoffAlertsEnabled(e.target.checked)}
                className="w-4 h-4 text-brand-600 rounded focus:ring-brand-500"
              />
            </label>
          </div>
        </div>

        {/* Security & Spam Protection */}
        <div className="glass-panel p-6 rounded-2xl border border-slate-200 bg-white space-y-4">
          <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3 flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-600" /> Spam &amp; Abuse Protection
          </h3>

          <div className="max-w-sm">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Max Messages per Minute (per visitor)
            </label>
            <input
              type="number"
              min={5}
              max={600}
              value={rateLimitPerMin}
              onChange={(e) => setRateLimitPerMin(Number(e.target.value))}
              className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 focus:bg-white transition"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Protects your AI budget by throttling rapid spam messages (recommended: 20–60).
            </p>
          </div>
        </div>

        {saveError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center gap-2"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Saving...
              </>
            ) : saved ? (
              <>
                <Check className="w-4 h-4" /> Settings Saved
              </>
            ) : (
              <>
                <Save className="w-4 h-4" /> Save Changes
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
