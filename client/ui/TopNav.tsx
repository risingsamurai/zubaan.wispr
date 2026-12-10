import React from 'react';
import type { Language } from '@zubaan/shared';
import { tx } from '@zubaan/shared';
import { Icon } from './Icon';

interface TopNavProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  activeProvider: string;
  isSessionActive: boolean;
  onOpenVoiceTest: () => void;
  onOpenChecklist: () => void;
  onToggleVoiceTrace?: () => void;
  brainMode?: 'ai' | 'classic' | 'auto' | 'gemini';
  lastRealProvider?: string | null;
  fallbackReason?: string | null;
  onOpenSettings?: () => void;
  onOpenCommand?: () => void;
  /** On /command: the shared "IN → REPLY · SCREEN" tag, and a handler that sets all three to one language. */
  commandLangTag?: string;
  onCommandLanguage?: (code: string) => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  language,
  onLanguageChange,
  activeProvider,
  isSessionActive,
  onOpenVoiceTest,
  onOpenChecklist,
  onToggleVoiceTrace,
  brainMode = 'classic',
  lastRealProvider,
  fallbackReason,
  onOpenSettings,
  onOpenCommand,
  commandLangTag,
  onCommandLanguage,
}) => {
  // Requirement 1: Show "AI: <provider>" only when a real provider answered the last request.
  // When no key is set or the adapter is fake, show "Classic" and NEVER "AI: Fake".
  const isRealAi = Boolean(lastRealProvider && lastRealProvider !== 'fake' && lastRealProvider !== 'fast_path');
  const chipLabel = isRealAi ? `AI: ${lastRealProvider}` : 'Classic';

  return (
    <header className="sticky top-0 z-40 h-16 bg-[#0A0A0A] border-b border-[#1F1F1F] px-6 md:px-12 flex items-center justify-between">
      {/* Wordmark in light weight */}
      <div className="flex items-center space-x-3">
        <span className="text-xl font-light tracking-[-0.03em] text-[#FAFAFA]">Zubaan</span>
        {isSessionActive && (
          <span className="w-2 h-2 rounded-full bg-[#F5A524] animate-pulse" title={tx("Voice Session Active")} />
        )}

        {/* Brain Chip (Section 10 & Requirement 1) */}
        <button
          onClick={onOpenSettings}
          data-voice="nav-brain-chip"
          title={
            fallbackReason
              ? `Fell back to Classic: ${fallbackReason}`
              : isRealAi
              ? `Active AI Provider: ${lastRealProvider}. Click to open settings.`
              : `Classic mode (Zero network / rule based). Click to open settings.`
          }
          className={`flex items-center gap-1.5 px-2 py-1 rounded border text-xs font-mono transition cursor-pointer ${
            isRealAi
              ? 'bg-blue-950/40 border-blue-800 text-blue-300 hover:border-blue-600'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-zinc-700'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              fallbackReason
                ? 'bg-amber-400 animate-pulse'
                : isRealAi
                ? 'bg-blue-400'
                : 'bg-zinc-500'
            }`}
          />
          <span>{chipLabel}</span>
          {fallbackReason && (
            <span className="text-amber-400 text-xs" title={fallbackReason}>
              <Icon name="alert" size={12} className="inline" />
            </span>
          )}
        </button>
      </div>

      {/* Right side controls */}
      <div className="flex min-w-0 items-center space-x-4 overflow-x-auto text-xs font-mono">
        {/* Language selector chip */}
        <select
          value={language}
          onChange={(e) => { const v = e.target.value as Language; if (onCommandLanguage) onCommandLanguage(v.slice(0, 2)); else onLanguageChange(v); }}
          data-voice="global-lang"
          title={commandLangTag ? `input → reply · screen: ${commandLangTag}` : undefined}
          className="bg-[#111111] border border-[#1F1F1F] text-gray-300 rounded px-2.5 py-1.5 outline-none hover:border-gray-500 transition cursor-pointer"
        >
          <option value="hi-IN">हिं (Hindi)</option>
          <option value="en-IN">EN (English)</option>
          <option value="kn-IN">ಕನ್ನ (Kannada)</option>
          <option value="mr-IN">मरा (Marathi)</option>
        </select>
        {commandLangTag && (
          <span data-testid="topnav-langs" className="hidden md:inline-block rounded border border-[#1F1F1F] bg-[#111111] px-2.5 py-1.5 text-gray-300" title="input → reply · screen">{commandLangTag}</span>
        )}

        {/* Speech Provider Chip */}
        <span className="hidden sm:inline-block px-2.5 py-1.5 rounded bg-[#111111] border border-[#1F1F1F] text-gray-400">
          {tx("Provider:")}{' '}{activeProvider}
        </span>

        {/* Hotkey hint */}
        <span className="hidden md:inline-block px-2.5 py-1.5 rounded bg-[#111111] border border-[#1F1F1F] text-gray-400">
          Ctrl+Space
        </span>

        {/* Checklist link */}
        {onOpenCommand && (
          <button
            type="button"
            onClick={onOpenCommand}
            data-voice="nav-command"
            data-testid="nav-command"
            className="px-2.5 py-1.5 rounded bg-sky-500/15 border border-sky-400/40 text-sky-100 hover:bg-sky-500/25 transition"
          >
            <span className="inline-flex items-center gap-1.5"><Icon name="cpu" size={14} />Zubaan Command</span>
          </button>
        )}

        <button
          onClick={onOpenChecklist}
          data-voice="nav-checklist"
          className="px-2.5 py-1.5 rounded bg-[#111111] border border-[#1F1F1F] text-white hover:bg-[#1a1a1a] transition"
        >
          /checklist
        </button>

        {/* Diagnostics / Test link */}
        <button
          onClick={onOpenVoiceTest}
          data-voice="nav-voice-test"
          className="px-2.5 py-1.5 rounded bg-[#111111] border border-[#1F1F1F] text-[#F5A524] hover:bg-[#1a1a1a] transition"
        >
          /voice-test
        </button>

        {/* Voice Trace toggle */}
        {onToggleVoiceTrace && (
          <button
            onClick={onToggleVoiceTrace}
            data-voice="global-trace"
            className="px-2.5 py-1.5 rounded bg-[#111111] border border-[#1F1F1F] text-emerald-400 hover:bg-[#1a1a1a] transition"
          >
            {tx("Trace")}
          </button>
        )}
      </div>
    </header>
  );
};
