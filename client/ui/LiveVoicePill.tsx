// client/ui/LiveVoicePill.tsx — the bottom voice pill ("BOL RAHI HOON · mic · END"), shared by every
// screen that runs the owner's voice session. Same look as ChalkTalk's pill (VOICE_WORKFLOW.md §4),
// with Zubaan's five states. It has no position of its own: the parent places it (fixed at the bottom
// of the main app, or under a mascot/illustration elsewhere).
import React, { useEffect, useState } from 'react';
import { tx, type PillState } from '@zubaan/shared';

export interface LiveVoicePillProps {
  /** 'off': no session yet (Command Center keeps the pill on screen; the mic button starts one). */
  state: PillState | 'off';
  /** 0..1, from the live mic (bars move only while listening). */
  micLevel?: number;
  micMuted?: boolean;
  /** 'live' = Gemini voice, 'browser' = device voice fallback, 'connecting' while Gemini starts. */
  engine?: 'live' | 'browser' | 'connecting' | 'reconnecting' | 'off';
  onToggleMic?: () => void;
  onEnd?: () => void;
  /** Instead of micLevel: a source the pill subscribes to (keeps the parent from re-rendering per frame). */
  micLevelSource?: { subscribeMicLevel: (fn: (level: number) => void) => () => void } | null;
  /** Command Center only: input → reply language tag, e.g. "HI → TA". */
  langTag?: string;
  /** Command Center only: engine wording ("OFFLINE · browser voice", "switching…"). */
  engineLabel?: string;
  /** ✕ (was the old bottom bar's cancel): shown while listening or waiting for "haan". Same handler as before. */
  onCancel?: () => void;
  /** ✓ (was the old bottom bar's confirm): shown only while a write waits for "haan". Same handler as before. */
  onConfirm?: () => void;
}

const LABEL: Record<PillState | 'off', string> = {
  off: 'Mic band · mic dabaiye',
  listening: 'Sun rahi hoon',
  thinking: 'Soch rahi hoon',
  speaking: 'Bol rahi hoon',
  'waiting-haan': 'Haan ka intezaar',
  ended: 'Session khatam',
};

const DOT: Record<PillState | 'off', string> = {
  off: 'bg-[#64748B]',
  listening: 'bg-[#94A3B8]',
  thinking: 'bg-[#F5B841] animate-pulse',
  speaking: 'bg-[#4ADE80] animate-pulse',
  'waiting-haan': 'bg-[#F5B841] animate-pulse',
  ended: 'bg-[#64748B]',
};

export const LiveVoicePill: React.FC<LiveVoicePillProps> = ({ state, micLevel: micLevelProp = 0, micMuted = false, engine = 'off', onToggleMic, onEnd, micLevelSource, langTag, engineLabel, onCancel, onConfirm }) => {
  const [subscribedLevel, setSubscribedLevel] = useState(0);
  useEffect(() => {
    if (!micLevelSource) return;
    let last = -1;
    return micLevelSource.subscribeMicLevel((l) => {
      const q = Math.round(l * 10) / 10; // re-render only when the meter would change
      if (q !== last) { last = q; setSubscribedLevel(q); }
    });
  }, [micLevelSource]);
  const micLevel = micLevelSource ? subscribedLevel : micLevelProp;
  const label = micMuted && (state === 'listening' || state === 'waiting-haan') ? 'Mic band hai' : LABEL[state];
  const dot = state === 'listening' && !micMuted && micLevel > 0.1 ? 'bg-[#FF5D22]' : DOT[state];
  const engineText = engineLabel || (engine === 'live' ? tx('Gemini awaaz') : engine === 'browser' ? tx('Browser awaaz') : engine === 'connecting' ? tx('Jod rahi hoon') : '');

  return (
    <div
      data-pill-state={state}
      data-pill-engine={engine}
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--z-surface-2,#18202B)] border border-[var(--z-border,rgba(255,255,255,.09))] text-[#FFFFFF] shadow-md select-none"
      style={{ minHeight: 44 }}
    >
      <span className={`w-2 h-2 rounded-full ${dot}`} />
      <span className="font-mono text-xs uppercase tracking-wider font-semibold whitespace-nowrap">{tx(label)}</span>
      {langTag && <span data-testid="pill-lang" className="font-mono text-xs uppercase tracking-wider text-sky-300 whitespace-nowrap">{langTag}</span>}

      {state === 'listening' && !micMuted && (
        <span className="inline-flex items-end gap-[2px] h-2.5" aria-hidden="true">
          {/* level meter (was the old bar's waveform): five bars from the real mic level */}
          {[0.06, 0.18, 0.32, 0.5, 0.72].map((thresh, i) => (
            <span key={i} className={`w-[3px] rounded-[1px] transition-all ${micLevel >= thresh ? 'bg-[var(--z-accent,#2DD4BF)] h-3' : 'bg-white/25 h-1'}`} />
          ))}
        </span>
      )}
      {state === 'thinking' && (
        <span className="inline-flex items-center gap-[3px] h-2.5" aria-hidden="true">
          {[0, 150, 300].map((d) => (
            <span key={d} className="w-[3px] h-[3px] rounded-full bg-white/70 animate-bounce" style={{ animationDelay: `${d}ms` }} />
          ))}
        </span>
      )}
      {state === 'speaking' && (
        <span className="inline-flex items-end gap-[2px] h-2.5" aria-hidden="true">
          {[0, 120, 240, 360].map((d) => (
            <span key={d} className="w-[2.5px] h-2.5 rounded-[1px] bg-[#4ADE80] animate-pulse" style={{ animationDelay: `${d}ms` }} />
          ))}
        </span>
      )}

      {engineText && state !== 'ended' && (
        <span className={`font-mono text-xs uppercase tracking-wider whitespace-nowrap hidden sm:inline ${engine === 'reconnecting' ? 'text-amber-300' : 'text-white/60'}`} data-testid="pill-engine-text">{engineText}</span>
      )}

      {(state === 'listening' || state === 'waiting-haan') && onCancel && (
        <button type="button" onClick={onCancel} data-voice="voice-pill-cancel" aria-label={tx('Cancel')} title={tx('Cancel')}
          className="p-1 rounded-full bg-white/10 hover:bg-white/20 text-white focus:outline-none focus:ring-1 focus:ring-white">
          <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" /></svg>
        </button>
      )}
      {state === 'waiting-haan' && onConfirm && (
        <button type="button" onClick={onConfirm} data-voice="voice-pill-confirm" aria-label={tx('Confirm')} title={tx('Confirm')}
          className="p-1 rounded-full bg-[var(--z-wait,#F5B841)] hover:opacity-90 text-black focus:outline-none focus:ring-1 focus:ring-white">
          <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
        </button>
      )}
      {state !== 'ended' && onToggleMic && (
        <button
          type="button"
          onClick={onToggleMic}
          data-voice="voice-pill-mic"
          aria-label={micMuted ? tx('Mic chalu karo') : tx('Mic band karo')}
          title={micMuted ? tx('Mic chalu karo') : tx('Mic band karo')}
          className="p-1 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer focus:outline-none focus:ring-1 focus:ring-white"
        >
          {micMuted ? (
            <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 2l20 20M9 9v2a3 3 0 0 0 5.1 2.1M15 9.3V5a3 3 0 0 0-5.9-.7M19 11a7 7 0 0 1-1.2 3.9M5 11a7 7 0 0 0 11 5.7M12 18v4" />
            </svg>
          ) : (
            <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 11a7 7 0 0 1-14 0M12 18v4" />
            </svg>
          )}
        </button>
      )}
      {state !== 'ended' && state !== 'off' && onEnd && (
        <button
          type="button"
          onClick={onEnd}
          data-voice="voice-pill-end"
          aria-label={tx('Session band karo')}
          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FF5D22] hover:bg-[#ff7240] text-[#0A0A0A] font-mono text-xs font-semibold uppercase cursor-pointer focus:outline-none focus:ring-1 focus:ring-white"
        >
          <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10.7 13.3a16 16 0 0 0 3.4 2.6l1.3-1.3a2 2 0 0 1 2.1-.5c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.5 2.1L7.9 9.7M22 2L2 22" />
          </svg>
          {tx('End')}
        </button>
      )}
    </div>
  );
};
