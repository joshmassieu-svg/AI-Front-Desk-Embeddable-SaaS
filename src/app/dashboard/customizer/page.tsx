'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Palette,
  Sparkles,
  Bot,
  Layout,
  Sliders,
  Check,
  Save,
  RotateCcw,
  Sun,
  Moon,
  Smartphone,
  Monitor,
  Code2,
  Plus,
  X,
  Loader2,
} from 'lucide-react';
import { useWebsite } from '@/context/website-context';
import type { WebsiteConfig } from '@/lib/types';

const colorPresets = ['#536df4', '#10b981', '#ec4899', '#8b5cf6', '#f59e0b', '#06b6d4', '#3b82f6'];

interface CustomizerConfig {
  theme: 'dark' | 'light' | 'auto';
  primaryColor: string;
  welcomeMessage: string;
  botName: string;
  botAvatar: string;
  launcherStyle: 'circle' | 'pill' | 'bar' | 'tab';
  launcherText: string;
  launcherTheme: 'solid' | 'cosmic' | 'sunset' | 'ocean' | 'rainbow' | 'glass';
  launcherAnimation: 'none' | 'pulse' | 'glow' | 'bounce' | 'float';
  enableParticleTrail: boolean;
  enableLoadingWaves: boolean;
  borderRadius: number;
  position: 'bottom-right' | 'bottom-left' | 'bottom-center';
  launcherPlaceholder: string;
  launcherPlaceholders: string[];
  placeholderEffect: 'typewriter' | 'dissolve' | 'break' | 'clip' | 'vertical-slide' | 'random' | 'none';
  placeholderSpeed: number;
  onlineStatus: 'online' | 'offline' | 'away';
  offlineMessage: string;
  leadFormEnabled: boolean;
  leadFormTitle: string;
  leadFields: {
    name: boolean;
    email: boolean;
    phone: boolean;
    company: boolean;
  };
}

const DEFAULT_CUSTOMIZER_CONFIG: CustomizerConfig = {
  theme: 'dark',
  primaryColor: '#536df4',
  welcomeMessage: '👋 Welcome! How can I assist you today?',
  botName: 'AI Copilot',
  botAvatar: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=120&h=120&q=80',
  launcherStyle: 'bar',
  launcherText: 'Ask AI',
  launcherTheme: 'solid',
  launcherAnimation: 'none',
  enableParticleTrail: false,
  enableLoadingWaves: false,
  borderRadius: 16,
  position: 'bottom-right',
  launcherPlaceholder: 'Type a question...',
  launcherPlaceholders: [
    'Ask me anything...',
    'How do I get started?',
    'What are your pricing plans?',
    'Book a live product demo...',
  ],
  placeholderEffect: 'random',
  placeholderSpeed: 3500,
  onlineStatus: 'online',
  offlineMessage: 'We are currently offline. Leave your email and our team will follow up!',
  leadFormEnabled: true,
  leadFormTitle: 'Want personalized onboarding?',
  leadFields: { name: true, email: true, phone: false, company: true },
};

function extractCustomizerConfig(site: WebsiteConfig): CustomizerConfig {
  return {
    theme: site.theme || DEFAULT_CUSTOMIZER_CONFIG.theme,
    primaryColor: site.primaryColor || DEFAULT_CUSTOMIZER_CONFIG.primaryColor,
    welcomeMessage: site.welcomeMessage ?? DEFAULT_CUSTOMIZER_CONFIG.welcomeMessage,
    botName: site.botName || DEFAULT_CUSTOMIZER_CONFIG.botName,
    botAvatar: site.botAvatar ?? DEFAULT_CUSTOMIZER_CONFIG.botAvatar,
    launcherStyle: site.launcherStyle || DEFAULT_CUSTOMIZER_CONFIG.launcherStyle,
    launcherText: site.launcherText ?? DEFAULT_CUSTOMIZER_CONFIG.launcherText,
    launcherTheme: site.launcherTheme || DEFAULT_CUSTOMIZER_CONFIG.launcherTheme,
    launcherAnimation: site.launcherAnimation || DEFAULT_CUSTOMIZER_CONFIG.launcherAnimation,
    enableParticleTrail: Boolean(site.enableParticleTrail),
    enableLoadingWaves: Boolean(site.enableLoadingWaves),
    borderRadius: typeof site.borderRadius === 'number' ? site.borderRadius : DEFAULT_CUSTOMIZER_CONFIG.borderRadius,
    position: site.position || DEFAULT_CUSTOMIZER_CONFIG.position,
    launcherPlaceholder: site.launcherPlaceholder ?? DEFAULT_CUSTOMIZER_CONFIG.launcherPlaceholder,
    launcherPlaceholders:
      Array.isArray(site.launcherPlaceholders) && site.launcherPlaceholders.length > 0
        ? site.launcherPlaceholders
        : DEFAULT_CUSTOMIZER_CONFIG.launcherPlaceholders,
    placeholderEffect: site.placeholderEffect || DEFAULT_CUSTOMIZER_CONFIG.placeholderEffect,
    placeholderSpeed:
      typeof site.placeholderSpeed === 'number' && site.placeholderSpeed >= 1500
        ? site.placeholderSpeed
        : DEFAULT_CUSTOMIZER_CONFIG.placeholderSpeed,
    onlineStatus: site.onlineStatus || DEFAULT_CUSTOMIZER_CONFIG.onlineStatus,
    offlineMessage: site.offlineMessage ?? DEFAULT_CUSTOMIZER_CONFIG.offlineMessage,
    leadFormEnabled: site.leadFormEnabled ?? DEFAULT_CUSTOMIZER_CONFIG.leadFormEnabled,
    leadFormTitle: site.leadFormTitle ?? DEFAULT_CUSTOMIZER_CONFIG.leadFormTitle,
    leadFields: {
      name: site.leadFields?.name ?? true,
      email: true,
      phone: site.leadFields?.phone ?? false,
      company: site.leadFields?.company ?? true,
    },
  };
}

function ParticleTrailCanvas({ theme, primaryColor, enabled }: { theme: string; primaryColor: string; enabled: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      size: number;
      color: string;
      alpha: number;
      decay: number;
    }> = [];

    const parent = canvas.parentElement;
    if (!parent) return;

    const spawnParticle = (x: number, y: number) => {
      const colors = ['#ffffff'];
      if (theme === 'cosmic') colors.push('#6366f1', '#d946ef');
      else if (theme === 'sunset') colors.push('#f97316', '#ec4899');
      else if (theme === 'ocean') colors.push('#14b8a6', '#3b82f6');
      else if (theme === 'rainbow') colors.push('#ff007f', '#7f00ff', '#00f0ff');
      else colors.push(primaryColor || '#536df4');

      particles.push({
        x: x + 50,
        y: y + 50,
        vx: (Math.random() - 0.5) * 1.2,
        vy: (Math.random() - 0.5) * 1.2 - 0.6,
        size: Math.random() * 2.5 + 1.5,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1,
        decay: Math.random() * 0.015 + 0.01,
      });
    };

    const handleMouseMove = (e: MouseEvent) => {
      const r = parent.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (Math.random() < 0.3) {
        spawnParticle(x, y);
      }
    };

    parent.addEventListener('mousemove', handleMouseMove);

    let lastSpawn = 0;
    const update = (timestamp: number) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const r = parent.getBoundingClientRect();
      if (canvas.width !== Math.round(r.width + 100) || canvas.height !== Math.round(r.height + 100)) {
        canvas.width = Math.round(r.width + 100);
        canvas.height = Math.round(r.height + 100);
      }

      if (timestamp - lastSpawn > 250) {
        spawnParticle(Math.random() * r.width, Math.random() * r.height);
        lastSpawn = timestamp;
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.alpha -= p.decay;
        if (p.alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = p.alpha;

        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.3, p.color);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      animationFrameId = requestAnimationFrame(update);
    };

    animationFrameId = requestAnimationFrame(update);

    return () => {
      parent.removeEventListener('mousemove', handleMouseMove);
      cancelAnimationFrame(animationFrameId);
    };
  }, [enabled, theme, primaryColor]);

  if (!enabled) return null;
  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        top: '-50px',
        left: '-50px',
        width: 'calc(100% + 100px)',
        height: 'calc(100% + 100px)',
        pointerEvents: 'none',
        zIndex: 3,
      }}
    />
  );
}

function WavesOverlay({ enabled }: { enabled: boolean }) {
  if (!enabled) return null;
  return (
    <div
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        borderRadius: 'inherit',
        pointerEvents: 'none',
        zIndex: 1,
        opacity: 0.35,
      }}
    >
      <svg
        viewBox="0 0 120 28"
        preserveAspectRatio="none"
        style={{ position: 'absolute', bottom: 0, left: 0, width: '200%', height: '100%' }}
      >
        <path d="M0 15 Q 30 0, 60 15 T 120 15 L 120 28 L 0 28 Z" className="mock-wave-1" fill="rgba(255,255,255,0.3)" />
        <path d="M0 18 Q 30 5, 60 18 T 120 18 L 120 28 L 0 28 Z" className="mock-wave-2" fill="rgba(255,255,255,0.4)" />
      </svg>
    </div>
  );
}

function RotatingPlaceholderPreview({
  placeholders,
  effect = 'random',
  speed = 3500,
  fallback = 'Ask AI anything...',
  textClassName = 'text-slate-300',
  caretColor = '#536df4',
}: {
  placeholders?: string[];
  effect?: string;
  speed?: number;
  fallback?: string;
  textClassName?: string;
  caretColor?: string;
}) {
  const listKey = (placeholders && placeholders.length > 0 ? placeholders : [fallback]).join('||');
  const list = placeholders && placeholders.length > 0 ? placeholders : [fallback];
  const [currentIndex, setCurrentIndex] = useState(0);
  const [displayText, setDisplayText] = useState(list[0] || fallback);
  const [animClass, setAnimClass] = useState('');
  const [isTypingCaret, setIsTypingCaret] = useState(false);

  useEffect(() => {
    setCurrentIndex(0);
    setDisplayText(list[0] || fallback);
    setAnimClass('');
    setIsTypingCaret(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey, fallback]);

  useEffect(() => {
    if (effect === 'none' || list.length <= 1) {
      setDisplayText(list[0] || fallback);
      setAnimClass('');
      setIsTypingCaret(false);
      return;
    }

    const allEffects = ['typewriter', 'dissolve', 'clip', 'vertical-slide'];
    let timer: ReturnType<typeof setTimeout> | null = null;
    let caretTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const runNext = () => {
      if (cancelled) return;
      const activeEffect =
        effect === 'random'
          ? allEffects[Math.floor(Math.random() * allEffects.length)]
          : effect === 'break'
          ? 'dissolve'
          : effect;
      const nextIdx = (currentIndex + 1) % list.length;
      const targetText = list[nextIdx] || fallback;

      if (activeEffect === 'typewriter') {
        const currText = list[currentIndex] || fallback;
        let charIdx = currText.length;
        setIsTypingCaret(true);

        const typeDelete = () => {
          if (cancelled) return;
          if (charIdx > 0) {
            charIdx--;
            setDisplayText(currText.substring(0, charIdx));
            timer = setTimeout(typeDelete, 30);
          } else {
            let addIdx = 0;
            const typeAdd = () => {
              if (cancelled) return;
              if (addIdx <= targetText.length) {
                setDisplayText(targetText.substring(0, addIdx));
                addIdx++;
                timer = setTimeout(typeAdd, 45);
              } else {
                caretTimer = setTimeout(() => {
                  if (!cancelled) setIsTypingCaret(false);
                }, 300);
                setCurrentIndex(nextIdx);
              }
            };
            typeAdd();
          }
        };
        typeDelete();
      } else {
        const outClass =
          activeEffect === 'clip'
            ? 'ph-effect-clip-out'
            : activeEffect === 'vertical-slide'
            ? 'ph-effect-slide-out'
            : 'ph-effect-dissolve-out';
        const inClass =
          activeEffect === 'clip'
            ? 'ph-effect-clip-in'
            : activeEffect === 'vertical-slide'
            ? 'ph-effect-slide-in'
            : 'ph-effect-dissolve-in';
        const duration = activeEffect === 'vertical-slide' ? 350 : 400;

        setAnimClass(outClass);
        timer = setTimeout(() => {
          if (cancelled) return;
          setDisplayText(targetText);
          setAnimClass(inClass);
          timer = setTimeout(() => {
            if (cancelled) return;
            setAnimClass('');
            setCurrentIndex(nextIdx);
          }, duration);
        }, duration);
      }
    };

    timer = setTimeout(runNext, speed);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (caretTimer) clearTimeout(caretTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex, listKey, effect, speed, fallback]);

  return (
    <span className={`truncate flex-1 text-[11px] relative z-10 ${textClassName} ${animClass}`}>
      {displayText}
      {isTypingCaret && (
        <span
          className="inline-block w-0.5 h-3 ml-0.5 animate-pulse align-middle"
          style={{ backgroundColor: caretColor }}
        />
      )}
    </span>
  );
}

function getLauncherThemeStyles(theme: CustomizerConfig['launcherTheme'], primaryColor: string) {
  switch (theme) {
    case 'cosmic':
      return {
        buttonStyle: { background: 'linear-gradient(135deg, #6366f1, #d946ef)' } as React.CSSProperties,
        buttonClass: '',
        barStyle: { backgroundColor: '#0b0d19', borderColor: '#6366f1' } as React.CSSProperties,
        barBtnStyle: { background: 'linear-gradient(135deg, #6366f1, #d946ef)' } as React.CSSProperties,
        sparkleColor: '#d946ef',
        glowColor: '#d946ef',
      };
    case 'sunset':
      return {
        buttonStyle: { background: 'linear-gradient(135deg, #f97316, #ec4899)' } as React.CSSProperties,
        buttonClass: '',
        barStyle: { backgroundColor: '#190d14', borderColor: '#ec4899' } as React.CSSProperties,
        barBtnStyle: { background: 'linear-gradient(135deg, #f97316, #ec4899)' } as React.CSSProperties,
        sparkleColor: '#f97316',
        glowColor: '#ec4899',
      };
    case 'ocean':
      return {
        buttonStyle: { background: 'linear-gradient(135deg, #14b8a6, #3b82f6)' } as React.CSSProperties,
        buttonClass: '',
        barStyle: { backgroundColor: '#081720', borderColor: '#14b8a6' } as React.CSSProperties,
        barBtnStyle: { background: 'linear-gradient(135deg, #14b8a6, #3b82f6)' } as React.CSSProperties,
        sparkleColor: '#14b8a6',
        glowColor: '#3b82f6',
      };
    case 'rainbow':
      return {
        buttonStyle: {} as React.CSSProperties,
        buttonClass: 'mock-rainbow-bg',
        barStyle: { backgroundColor: '#110c1e', borderColor: '#7f00ff' } as React.CSSProperties,
        barBtnStyle: {} as React.CSSProperties,
        barBtnClass: 'mock-rainbow-bg',
        sparkleColor: '#00f0ff',
        glowColor: '#7f00ff',
      };
    case 'glass':
      return {
        buttonStyle: {
          backgroundColor: 'rgba(15, 23, 42, 0.72)',
          backdropFilter: 'blur(12px)',
          border: '1px solid rgba(255, 255, 255, 0.25)',
        } as React.CSSProperties,
        buttonClass: '',
        barStyle: {
          backgroundColor: 'rgba(15, 23, 42, 0.72)',
          backdropFilter: 'blur(12px)',
          borderColor: 'rgba(255, 255, 255, 0.25)',
        } as React.CSSProperties,
        barBtnStyle: { backgroundColor: primaryColor } as React.CSSProperties,
        sparkleColor: primaryColor,
        glowColor: 'rgba(255, 255, 255, 0.5)',
      };
    default:
      return {
        buttonStyle: { backgroundColor: primaryColor } as React.CSSProperties,
        buttonClass: '',
        barStyle: { backgroundColor: '#0f172a', borderColor: 'rgba(255, 255, 255, 0.16)' } as React.CSSProperties,
        barBtnStyle: { backgroundColor: primaryColor } as React.CSSProperties,
        sparkleColor: primaryColor,
        glowColor: primaryColor,
      };
  }
}

export default function CustomizerPage() {
  const { currentSite, currentSiteId, isLoading, updateWebsite } = useWebsite();
  const [activeTab, setActiveTab] = useState<'appearance' | 'launcher' | 'behavior' | 'identity' | 'leadForm'>('appearance');
  const [newPlaceholder, setNewPlaceholder] = useState('');
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const [config, setConfig] = useState<CustomizerConfig>(DEFAULT_CUSTOMIZER_CONFIG);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'desktop' | 'mobile'>('desktop');

  useEffect(() => {
    if (currentSite && currentSite.id) {
      setConfig(extractCustomizerConfig(currentSite));
      setAvatarFailed(false);
    }
  }, [currentSite]);

  useEffect(() => {
    setAvatarFailed(false);
  }, [config.botAvatar]);

  const handleSave = async () => {
    if (!currentSiteId || !currentSite) {
      setSaveError('Please select or create a website first.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    setSavedSuccess(false);
    try {
      await updateWebsite(config);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err: any) {
      console.error(err);
      setSaveError(err?.message || 'Could not save your changes. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setConfig({
      ...DEFAULT_CUSTOMIZER_CONFIG,
      leadFields: { ...DEFAULT_CUSTOMIZER_CONFIG.leadFields },
      launcherPlaceholders: [...DEFAULT_CUSTOMIZER_CONFIG.launcherPlaceholders],
    });
    setSaveError(null);
    setSavedSuccess(false);
  };

  const copyEmbedSnippet = async () => {
    const siteId = currentSite?.id || currentSiteId || 'site_default';
    const snippet = `<script src="${window.location.origin}/embed.js" data-website-id="${siteId}" async></script>`;
    try {
      await navigator.clipboard.writeText(snippet);
      if (typeof window !== 'undefined') {
        localStorage.setItem('flowdexx_embed_copied', 'true');
      }
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 2500);
    } catch {
      setSaveError('Could not copy to clipboard. You can copy it from the Embed Snippet page.');
    }
  };

  if (isLoading && !currentSite) {
    return (
      <div className="max-w-7xl mx-auto py-24 flex flex-col items-center justify-center text-slate-500 gap-3 font-sans">
        <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
        <p className="text-xs font-semibold">Loading your widget settings...</p>
      </div>
    );
  }

  const isDarkPreview = config.theme === 'dark';
  const themeStyles = getLauncherThemeStyles(config.launcherTheme, config.primaryColor);
  const previewGreeting =
    config.onlineStatus === 'offline' && config.offlineMessage.trim()
      ? config.offlineMessage
      : config.welcomeMessage;
  const previewStatusDot =
    config.onlineStatus === 'offline'
      ? 'bg-slate-400'
      : config.onlineStatus === 'away'
      ? 'bg-amber-400'
      : 'bg-emerald-500 animate-pulse';
  const previewStatusText =
    config.onlineStatus === 'offline'
      ? 'Currently Offline'
      : config.onlineStatus === 'away'
      ? 'Currently Away'
      : 'AI Online';
  const previewStatusTextColor =
    config.onlineStatus === 'offline'
      ? 'text-slate-400'
      : config.onlineStatus === 'away'
      ? 'text-amber-500'
      : 'text-emerald-500';

  return (
    <div className="space-y-6 max-w-7xl mx-auto font-sans pb-16">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Palette className="w-5 h-5 text-brand-600" /> Widget Customizer
          </h2>
          <p className="text-slate-500 text-xs mt-0.5">
            Design your embeddable AI assistant widget and preview changes live before publishing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleResetDefaults}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
          </button>

          <button
            onClick={copyEmbedSnippet}
            className="px-3.5 py-2 text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-200 hover:bg-brand-100 rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            {copiedSnippet ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied Code!
              </>
            ) : (
              <>
                <Code2 className="w-3.5 h-3.5" /> Copy Snippet
              </>
            )}
          </button>

          <div className="flex flex-col items-end gap-1.5">
            <button
              onClick={handleSave}
              disabled={saving || isLoading}
              className="px-5 py-2 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-xl shadow-sm transition flex items-center gap-2 cursor-pointer"
            >
              {saving ? 'Saving...' : savedSuccess ? '✓ Saved Live!' : (
                <>
                  <Save className="w-4 h-4" /> Save & Publish
                </>
              )}
            </button>
            {saveError && (
              <span className="text-[11px] font-semibold text-rose-600">{saveError}</span>
            )}
          </div>
        </div>
      </div>

      {/* 3-Column Layout Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ================= COLUMN 1: LEFT NAV (3 COLS) ================= */}
        <div className="lg:col-span-3 space-y-5">
          <div className="glass-panel p-3 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-1">
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider px-3 py-1.5 mb-1">
              Customize Sections
            </div>
            {[
              { id: 'appearance', label: 'Appearance & Colors', icon: Palette },
              { id: 'launcher', label: 'Launcher & Effects', icon: Layout },
              { id: 'behavior', label: 'Online Behavior', icon: Sliders },
              { id: 'identity', label: 'Bot Identity & Text', icon: Bot },
              { id: 'leadForm', label: 'Lead Capture Form', icon: Sparkles },
            ].map((tab) => {
              const TabIcon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as typeof activeTab)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition text-left ${
                    isActive
                      ? 'bg-[#FFFFE0] text-amber-900 border border-amber-300 shadow-xs'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <TabIcon className={`w-4 h-4 ${isActive ? 'text-amber-800' : 'text-slate-400'}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ================= COLUMN 2: CENTER HERO LIVE PREVIEW CANVAS (5 COLS) ================= */}
        <div className="lg:col-span-5 lg:sticky lg:top-6">
          <div className="glass-panel p-5 rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col items-center">
            {/* Viewport Header Bar */}
            <div className="w-full flex items-center justify-between mb-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">Live Preview Canvas</span>
                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                  Real-time Sync
                </span>
              </div>

              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                <button
                  onClick={() => setPreviewTab('desktop')}
                  className={`p-1.5 rounded-md transition ${previewTab === 'desktop' ? 'bg-brand-600 text-white' : 'text-slate-500 hover:text-slate-900'}`}
                  title="Desktop Preview"
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setPreviewTab('mobile')}
                  className={`p-1.5 rounded-md transition ${previewTab === 'mobile' ? 'bg-brand-600 text-white' : 'text-slate-500 hover:text-slate-900'}`}
                  title="Mobile Preview"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Simulated Host Webpage Viewport */}
            <div
              className={`w-full transition-all duration-300 relative rounded-2xl border border-slate-200 bg-slate-50/70 overflow-hidden flex flex-col justify-between ${
                previewTab === 'mobile' ? 'max-w-[320px] h-[550px]' : 'h-[550px]'
              }`}
            >
              {/* Simulated Browser Bar */}
              <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 shrink-0">
                <div className="flex gap-1.5">
                  <div className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                  <div className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                </div>
                <div className="flex-1 bg-slate-100 px-3 py-1 rounded-md text-[11px] text-slate-500 text-center truncate border border-slate-200 font-mono">
                  https://{currentSite?.domain || 'yourwebsite.com'}
                </div>
              </div>

              {/* Host Website Background Mock */}
              <div className="p-6 space-y-4 opacity-40 select-none">
                <div className="h-6 w-1/3 bg-slate-300 rounded-md" />
                <div className="h-4 w-2/3 bg-slate-200 rounded-md" />
                <div className="h-24 w-full bg-slate-200/60 rounded-xl" />
                <div className="grid grid-cols-2 gap-3">
                  <div className="h-16 bg-slate-200/80 rounded-lg" />
                  <div className="h-16 bg-slate-200/80 rounded-lg" />
                </div>
              </div>

              {/* Widget Frame Component Mock inside Host Viewport */}
              <div
                className={`absolute bottom-4 ${
                  previewTab === 'mobile'
                    ? 'inset-x-3 items-center'
                    : config.position === 'bottom-left'
                    ? 'left-4 items-start'
                    : config.position === 'bottom-center'
                    ? 'left-1/2 -translate-x-1/2 items-center'
                    : 'right-4 items-end'
                } flex flex-col`}
              >
                {/* Chat Panel Box */}
                <div
                  className={`${
                    previewTab === 'mobile' ? 'w-full max-w-[290px] h-[395px]' : 'w-[300px] h-[410px]'
                  } mb-3 flex flex-col overflow-hidden shadow-2xl border transition-all`}
                  style={{
                    backgroundColor: isDarkPreview ? '#0f172a' : '#ffffff',
                    color: isDarkPreview ? '#f8fafc' : '#0f172a',
                    borderColor: isDarkPreview ? '#334155' : '#e2e8f0',
                    borderRadius: `${config.borderRadius}px`,
                  }}
                >
                  {/* Header */}
                  <div
                    className="p-3 border-b flex items-center justify-between"
                    style={{
                      backgroundColor: isDarkPreview ? '#1e293b' : '#f8fafc',
                      borderColor: isDarkPreview ? '#334155' : '#e2e8f0',
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {config.botAvatar && !avatarFailed ? (
                        <img
                          src={config.botAvatar}
                          alt={config.botName}
                          onError={() => setAvatarFailed(true)}
                          className="w-7 h-7 rounded-full object-cover border-2 shrink-0"
                          style={{ borderColor: config.primaryColor }}
                        />
                      ) : (
                        <div
                          className="w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: config.primaryColor }}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{config.botName || 'AI Assistant'}</div>
                        <div className={`flex items-center gap-1 text-[10px] font-semibold ${previewStatusTextColor}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${previewStatusDot}`} />
                          {previewStatusText}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Body Thread */}
                  <div className="flex-1 p-3 space-y-3 overflow-y-auto text-xs">
                    <div
                      className="p-3 rounded-xl max-w-[88%] border text-xs leading-relaxed"
                      style={{
                        backgroundColor: isDarkPreview ? '#1e293b' : '#f1f5f9',
                        borderColor: isDarkPreview ? '#334155' : '#cbd5e1',
                      }}
                    >
                      {previewGreeting}
                    </div>

                    {config.leadFormEnabled && (
                      <div
                        className="p-3 rounded-xl border space-y-2"
                        style={{
                          backgroundColor: isDarkPreview ? '#1e293b' : '#f8fafc',
                          borderColor: `${config.primaryColor}55`,
                        }}
                      >
                        <div className="font-semibold text-[11px]">{config.leadFormTitle}</div>
                        {config.leadFields.name && (
                          <input
                            disabled
                            placeholder="Your name"
                            className="w-full px-2 py-1 rounded border text-[10px]"
                            style={{
                              backgroundColor: isDarkPreview ? '#0f172a' : '#ffffff',
                              borderColor: isDarkPreview ? '#475569' : '#cbd5e1',
                              color: isDarkPreview ? '#f8fafc' : '#0f172a',
                            }}
                          />
                        )}
                        <input
                          disabled
                          placeholder="Email address *"
                          className="w-full px-2 py-1 rounded border text-[10px]"
                          style={{
                            backgroundColor: isDarkPreview ? '#0f172a' : '#ffffff',
                            borderColor: isDarkPreview ? '#475569' : '#cbd5e1',
                            color: isDarkPreview ? '#f8fafc' : '#0f172a',
                          }}
                        />
                        {config.leadFields.phone && (
                          <input
                            disabled
                            placeholder="Phone number"
                            className="w-full px-2 py-1 rounded border text-[10px]"
                            style={{
                              backgroundColor: isDarkPreview ? '#0f172a' : '#ffffff',
                              borderColor: isDarkPreview ? '#475569' : '#cbd5e1',
                              color: isDarkPreview ? '#f8fafc' : '#0f172a',
                            }}
                          />
                        )}
                        {config.leadFields.company && (
                          <input
                            disabled
                            placeholder="Company"
                            className="w-full px-2 py-1 rounded border text-[10px]"
                            style={{
                              backgroundColor: isDarkPreview ? '#0f172a' : '#ffffff',
                              borderColor: isDarkPreview ? '#475569' : '#cbd5e1',
                              color: isDarkPreview ? '#f8fafc' : '#0f172a',
                            }}
                          />
                        )}
                        <button
                          type="button"
                          className="w-full py-1 rounded font-bold text-[11px] text-white shadow-xs"
                          style={{ backgroundColor: config.primaryColor }}
                        >
                          Send Details
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Input Footer */}
                  <div
                    className="p-2 border-t flex gap-2"
                    style={{
                      backgroundColor: isDarkPreview ? '#1e293b' : '#f8fafc',
                      borderColor: isDarkPreview ? '#334155' : '#e2e8f0',
                    }}
                  >
                    <input
                      disabled
                      placeholder="Ask a question..."
                      className="flex-1 px-3 py-1 rounded-full border text-xs"
                      style={{
                        backgroundColor: isDarkPreview ? '#0f172a' : '#ffffff',
                        borderColor: isDarkPreview ? '#475569' : '#e2e8f0',
                        color: isDarkPreview ? '#f8fafc' : '#0f172a',
                      }}
                    />
                    <div
                      className="w-7 h-7 rounded-full flex items-center justify-center text-white shadow-xs shrink-0"
                      style={{ backgroundColor: config.primaryColor }}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </div>

                {/* Floating Launcher Variant Mock */}
                <div
                  className={`launcher-animation-wrap mock-anim-${config.launcherAnimation || 'none'}`}
                  style={{ '--mock-glow-color': themeStyles.glowColor } as React.CSSProperties}
                >
                  {config.launcherStyle === 'bar' ? (
                    <div
                      className={`${
                        previewTab === 'mobile' ? 'w-[250px]' : 'w-[270px]'
                      } h-10 rounded-full text-slate-200 border px-3 flex items-center gap-2 text-xs shadow-lg relative overflow-hidden`}
                      style={themeStyles.barStyle}
                    >
                      <WavesOverlay enabled={config.enableLoadingWaves} />
                      <ParticleTrailCanvas
                        theme={config.launcherTheme}
                        primaryColor={config.primaryColor}
                        enabled={config.enableParticleTrail}
                      />
                      <Sparkles
                        className="w-4 h-4 shrink-0 relative z-10"
                        style={{ color: themeStyles.sparkleColor }}
                      />
                      <RotatingPlaceholderPreview
                        placeholders={config.launcherPlaceholders}
                        effect={config.placeholderEffect}
                        speed={config.placeholderSpeed}
                        fallback={config.launcherPlaceholder || 'Ask me anything...'}
                        textClassName="text-slate-300"
                        caretColor={themeStyles.sparkleColor}
                      />
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] relative z-10 shrink-0 ${themeStyles.barBtnClass || ''}`}
                        style={themeStyles.barBtnStyle}
                      >
                        ➔
                      </div>
                    </div>
                  ) : config.launcherStyle === 'pill' ? (
                    <div
                      className={`px-4 py-2 rounded-full text-white font-semibold text-xs flex items-center gap-2 shadow-md cursor-pointer relative overflow-hidden ${themeStyles.buttonClass}`}
                      style={themeStyles.buttonStyle}
                    >
                      <WavesOverlay enabled={config.enableLoadingWaves} />
                      <ParticleTrailCanvas
                        theme={config.launcherTheme}
                        primaryColor={config.primaryColor}
                        enabled={config.enableParticleTrail}
                      />
                      <Sparkles className="w-4 h-4 relative z-10" />
                      <span className="relative z-10">{config.launcherText || 'Ask AI'}</span>
                    </div>
                  ) : config.launcherStyle === 'tab' ? (
                    <div
                      className={`px-4 py-1.5 rounded-t-xl text-white font-semibold text-xs flex items-center gap-1.5 shadow-md cursor-pointer relative overflow-hidden ${themeStyles.buttonClass}`}
                      style={themeStyles.buttonStyle}
                    >
                      <WavesOverlay enabled={config.enableLoadingWaves} />
                      <ParticleTrailCanvas
                        theme={config.launcherTheme}
                        primaryColor={config.primaryColor}
                        enabled={config.enableParticleTrail}
                      />
                      <Sparkles className="w-3.5 h-3.5 relative z-10" />
                      <span className="relative z-10">{config.launcherText || 'Need Help?'}</span>
                    </div>
                  ) : (
                    <div
                      className={`w-11 h-11 rounded-full flex items-center justify-center text-white shadow-md cursor-pointer relative overflow-hidden ${themeStyles.buttonClass}`}
                      style={themeStyles.buttonStyle}
                    >
                      <WavesOverlay enabled={config.enableLoadingWaves} />
                      <ParticleTrailCanvas
                        theme={config.launcherTheme}
                        primaryColor={config.primaryColor}
                        enabled={config.enableParticleTrail}
                      />
                      <Sparkles className="w-5 h-5 relative z-10" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ================= COLUMN 3: SELECTED SETTINGS PANEL (4 COLS) ================= */}
        <div className="lg:col-span-4 space-y-5">
          <div className="glass-panel p-5 rounded-2xl border border-slate-200 bg-white shadow-sm space-y-5">
            {/* Header Title reflecting activeTab */}
            <div className="border-b border-slate-100 pb-3">
              <span className="text-[10px] font-bold text-brand-600 uppercase tracking-wider block mb-0.5">
                Selected Settings Panel
              </span>
              <h3 className="text-base font-bold text-slate-900 capitalize flex items-center gap-2">
                {activeTab === 'appearance' && (
                  <>
                    <Palette className="w-4 h-4 text-brand-600" /> Appearance & Colors
                  </>
                )}
                {activeTab === 'launcher' && (
                  <>
                    <Layout className="w-4 h-4 text-brand-600" /> Launcher & Effects
                  </>
                )}
                {activeTab === 'behavior' && (
                  <>
                    <Sliders className="w-4 h-4 text-brand-600" /> Online Behavior
                  </>
                )}
                {activeTab === 'identity' && (
                  <>
                    <Bot className="w-4 h-4 text-brand-600" /> Bot Identity & Greeting
                  </>
                )}
                {activeTab === 'leadForm' && (
                  <>
                    <Sparkles className="w-4 h-4 text-purple-600" /> Lead Capture Settings
                  </>
                )}
              </h3>
            </div>

            {/* TAB 1: APPEARANCE */}
            {activeTab === 'appearance' && (
              <div className="space-y-5">
                {/* Primary Brand Color */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-2">Primary Brand Color</label>
                  <div className="flex items-center gap-2.5 mb-3">
                    {colorPresets.map((c) => (
                      <button
                        key={c}
                        onClick={() => setConfig({ ...config, primaryColor: c })}
                        className={`w-7 h-7 rounded-full border-2 transition flex items-center justify-center ${
                          config.primaryColor === c ? 'border-brand-600 scale-110 shadow-sm' : 'border-transparent hover:scale-105'
                        }`}
                        style={{ backgroundColor: c }}
                      >
                        {config.primaryColor === c && <Check className="w-3.5 h-3.5 text-white" />}
                      </button>
                    ))}
                  </div>
                  <input
                    type="color"
                    value={config.primaryColor}
                    onChange={(e) => setConfig({ ...config, primaryColor: e.target.value })}
                    className="w-full h-8 bg-white border border-slate-200 rounded-lg cursor-pointer px-1"
                  />
                </div>

                {/* Theme Selector */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-2">Widget Theme</label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={() => setConfig({ ...config, theme: 'dark' })}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
                        config.theme === 'dark'
                          ? 'bg-[#FFFFE0] border-amber-300 text-slate-900 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5 text-brand-600" /> Dark Mode
                    </button>
                    <button
                      onClick={() => setConfig({ ...config, theme: 'light' })}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
                        config.theme === 'light'
                          ? 'bg-[#FFFFE0] border-amber-300 text-slate-900 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5 text-amber-500" /> Light Mode
                    </button>
                  </div>
                </div>

                {/* Corner Roundness */}
                <div>
                  <div className="flex justify-between text-xs font-semibold text-slate-700 mb-2">
                    <span>Corner Roundness</span>
                    <span className="text-brand-600 font-mono font-bold">{config.borderRadius}px</span>
                  </div>
                  <input
                    type="range"
                    min="4"
                    max="24"
                    value={config.borderRadius}
                    onChange={(e) => setConfig({ ...config, borderRadius: parseInt(e.target.value, 10) })}
                    className="w-full accent-brand-600 bg-slate-100 h-1.5 rounded-lg cursor-pointer"
                  />
                </div>
              </div>
            )}

            {/* TAB 2: LAUNCHER */}
            {activeTab === 'launcher' && (
              <div className="space-y-5">
                {/* Launcher Type */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-2">Launcher Type</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'bar', label: '✨ Ask AI Bar' },
                      { id: 'circle', label: '⚪ Circle Icon' },
                      { id: 'pill', label: '💊 Pill Button' },
                      { id: 'tab', label: '🔖 Side Tab' },
                    ].map((st) => (
                      <button
                        key={st.id}
                        onClick={() => setConfig({ ...config, launcherStyle: st.id as CustomizerConfig['launcherStyle'] })}
                        className={`px-3 py-2.5 rounded-xl border text-xs font-semibold transition text-center ${
                          config.launcherStyle === st.id
                            ? 'bg-[#FFFFE0] border-amber-300 text-slate-900 shadow-xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Button Label for Pill / Side Tab */}
                {(config.launcherStyle === 'pill' || config.launcherStyle === 'tab') && (
                  <div className="pt-2 border-t border-slate-100">
                    <label className="text-xs font-semibold text-slate-700 block mb-1.5">Button Text</label>
                    <input
                      type="text"
                      value={config.launcherText}
                      placeholder={config.launcherStyle === 'tab' ? 'Need Help?' : 'Ask AI'}
                      onChange={(e) => setConfig({ ...config, launcherText: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 font-medium"
                    />
                  </div>
                )}

                {/* Placeholders if Bar */}
                {config.launcherStyle === 'bar' && (
                  <div className="space-y-4 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-700">Rotating Placeholders</label>
                      <span className="text-[10px] text-slate-500 font-mono">
                        {(config.launcherPlaceholders || []).length} items
                      </span>
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Add placeholder..."
                        value={newPlaceholder}
                        onChange={(e) => setNewPlaceholder(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && newPlaceholder.trim()) {
                            e.preventDefault();
                            setConfig({
                              ...config,
                              launcherPlaceholders: [...(config.launcherPlaceholders || []), newPlaceholder.trim()],
                            });
                            setNewPlaceholder('');
                          }
                        }}
                        className="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600"
                      />
                      <button
                        onClick={() => {
                          if (newPlaceholder.trim()) {
                            setConfig({
                              ...config,
                              launcherPlaceholders: [...(config.launcherPlaceholders || []), newPlaceholder.trim()],
                            });
                            setNewPlaceholder('');
                          }
                        }}
                        className="px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white font-semibold text-xs rounded-xl transition flex items-center gap-1 shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add
                      </button>
                    </div>

                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {(config.launcherPlaceholders || []).map((ph, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#FFFFE0] border border-amber-200 text-xs text-slate-800"
                        >
                          <span className="truncate pr-2 font-mono text-[11px]">{ph}</span>
                          <button
                            onClick={() => {
                              const updated = (config.launcherPlaceholders || []).filter((_, i) => i !== idx);
                              setConfig({ ...config, launcherPlaceholders: updated });
                            }}
                            className="text-slate-400 hover:text-rose-600 p-0.5 rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Placeholder Animation Style & Speed */}
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">Text Effect</label>
                        <select
                          value={config.placeholderEffect}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              placeholderEffect: e.target.value as CustomizerConfig['placeholderEffect'],
                            })
                          }
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600"
                        >
                          <option value="random">Random Mix</option>
                          <option value="typewriter">Typewriter</option>
                          <option value="dissolve">Soft Fade</option>
                          <option value="vertical-slide">Vertical Slide</option>
                          <option value="clip">Wipe Reveal</option>
                          <option value="break">Scatter Letters</option>
                          <option value="none">No Animation</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">Change Speed</label>
                        <select
                          value={config.placeholderSpeed}
                          onChange={(e) =>
                            setConfig({ ...config, placeholderSpeed: parseInt(e.target.value, 10) })
                          }
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600"
                        >
                          <option value={2200}>Fast (2.2s)</option>
                          <option value={3500}>Normal (3.5s)</option>
                          <option value={5000}>Slow (5s)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* Position */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-2">Screen Position</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'bottom-right', label: 'Bottom Right' },
                      { id: 'bottom-center', label: 'Center' },
                      { id: 'bottom-left', label: 'Bottom Left' },
                    ].map((pos) => (
                      <button
                        key={pos.id}
                        onClick={() => setConfig({ ...config, position: pos.id as CustomizerConfig['position'] })}
                        className={`px-2 py-2 rounded-xl border text-[11px] font-semibold transition text-center ${
                          config.position === pos.id
                            ? 'bg-[#FFFFE0] border-amber-300 text-slate-900 shadow-xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {pos.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Launcher Color Style */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-2">Launcher Color Style</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'solid', label: 'Solid' },
                      { id: 'cosmic', label: 'Cosmic' },
                      { id: 'sunset', label: 'Sunset' },
                      { id: 'ocean', label: 'Ocean' },
                      { id: 'rainbow', label: 'Rainbow' },
                      { id: 'glass', label: 'Glass' },
                    ].map((th) => (
                      <button
                        key={th.id}
                        onClick={() => setConfig({ ...config, launcherTheme: th.id as CustomizerConfig['launcherTheme'] })}
                        className={`px-2 py-2 rounded-xl border text-[11px] font-semibold transition text-center ${
                          config.launcherTheme === th.id
                            ? 'bg-[#FFFFE0] border-amber-300 text-slate-900 shadow-xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {th.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Idle Animation */}
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-2">Idle Animation</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'none', label: 'Static' },
                      { id: 'pulse', label: 'Soft Pulse' },
                      { id: 'glow', label: 'Glow' },
                      { id: 'bounce', label: 'Bounce' },
                      { id: 'float', label: 'Floating' },
                    ].map((an) => (
                      <button
                        key={an.id}
                        onClick={() =>
                          setConfig({ ...config, launcherAnimation: an.id as CustomizerConfig['launcherAnimation'] })
                        }
                        className={`px-2 py-2 rounded-xl border text-[11px] font-semibold transition text-center ${
                          config.launcherAnimation === an.id
                            ? 'bg-[#FFFFE0] border-amber-300 text-slate-900 shadow-xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {an.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Extra Visual Effects */}
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <label className="text-xs font-semibold text-slate-700 block">Visual Effects</label>
                  <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                    <span>Sparkle Trail</span>
                    <input
                      type="checkbox"
                      checked={config.enableParticleTrail}
                      onChange={(e) => setConfig({ ...config, enableParticleTrail: e.target.checked })}
                      className="w-4 h-4 accent-brand-600 rounded cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                    <span>Wave Background</span>
                    <input
                      type="checkbox"
                      checked={config.enableLoadingWaves}
                      onChange={(e) => setConfig({ ...config, enableLoadingWaves: e.target.checked })}
                      className="w-4 h-4 accent-brand-600 rounded cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* TAB 3: BEHAVIOR */}
            {activeTab === 'behavior' && (
              <div className="space-y-5">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-2">Online Status</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['online', 'away', 'offline'] as const).map((st) => (
                      <button
                        key={st}
                        onClick={() => setConfig({ ...config, onlineStatus: st })}
                        className={`px-2 py-2 rounded-xl border text-xs font-semibold capitalize transition text-center ${
                          config.onlineStatus === st
                            ? 'bg-[#FFFFE0] border-amber-300 text-slate-900 shadow-xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">Offline Fallback Message</label>
                  <textarea
                    rows={4}
                    value={config.offlineMessage}
                    onChange={(e) => setConfig({ ...config, offlineMessage: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 resize-none"
                  />
                </div>
              </div>
            )}

            {/* TAB 4: IDENTITY */}
            {activeTab === 'identity' && (
              <div className="space-y-5">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">Assistant Name</label>
                  <input
                    type="text"
                    value={config.botName}
                    onChange={(e) => setConfig({ ...config, botName: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 font-medium"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">Welcome Greeting</label>
                  <textarea
                    rows={4}
                    value={config.welcomeMessage}
                    onChange={(e) => setConfig({ ...config, welcomeMessage: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 resize-none leading-relaxed"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">Avatar Image URL</label>
                  <input
                    type="text"
                    value={config.botAvatar}
                    onChange={(e) => setConfig({ ...config, botAvatar: e.target.value })}
                    placeholder="https://example.com/avatar.png"
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 font-mono text-[11px]"
                  />
                </div>
              </div>
            )}

            {/* TAB 5: LEAD FORM */}
            {activeTab === 'leadForm' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <span className="text-xs font-bold text-slate-800">Enable Lead Capture Form</span>
                  <input
                    type="checkbox"
                    checked={config.leadFormEnabled}
                    onChange={(e) => setConfig({ ...config, leadFormEnabled: e.target.checked })}
                    className="w-4 h-4 accent-brand-600 rounded cursor-pointer"
                  />
                </div>

                {config.leadFormEnabled && (
                  <>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1.5">Lead Form Card Title</label>
                      <input
                        type="text"
                        value={config.leadFormTitle}
                        onChange={(e) => setConfig({ ...config, leadFormTitle: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-brand-600 font-medium"
                      />
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-slate-100">
                      <label className="text-xs font-semibold text-slate-700 block">Fields to Ask For</label>
                      <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                        <span>Name</span>
                        <input
                          type="checkbox"
                          checked={config.leadFields.name}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              leadFields: { ...config.leadFields, name: e.target.checked },
                            })
                          }
                          className="w-4 h-4 accent-brand-600 rounded cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center justify-between text-xs text-slate-400">
                        <span>Email (always required)</span>
                        <input
                          type="checkbox"
                          checked
                          disabled
                          className="w-4 h-4 accent-brand-600 rounded"
                        />
                      </label>
                      <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                        <span>Phone Number</span>
                        <input
                          type="checkbox"
                          checked={config.leadFields.phone}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              leadFields: { ...config.leadFields, phone: e.target.checked },
                            })
                          }
                          className="w-4 h-4 accent-brand-600 rounded cursor-pointer"
                        />
                      </label>
                      <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                        <span>Company</span>
                        <input
                          type="checkbox"
                          checked={config.leadFields.company}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              leadFields: { ...config.leadFields, company: e.target.checked },
                            })
                          }
                          className="w-4 h-4 accent-brand-600 rounded cursor-pointer"
                        />
                      </label>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
