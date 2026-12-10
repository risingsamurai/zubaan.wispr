// client/modules/CommandMode.tsx — Zubaan Command: a full-screen section (route /command) where the owner speaks
// naturally and the existing pipeline does the work. A robot in the centre; the live plan as circles around it.
// Every circle lights ONLY when its real event arrives (App dispatches COMMAND_EVENT at each real step: plan received,
// step executed, read-back pending, confirmed/rejected, spoken). No timers fake progress. The right panel is App's own
// module screen (reused as is, moved there with CSS). Writes still stop for "haan" — the yes is recognised by the
// restricted classifier (/api/command/confirm) and then the plain "haan" goes through the EXISTING confirmation flow.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  COMMAND_FEATURES, commandText, humanStepLabel, commandSuggestions, commandLang,
  COMMAND_EXIT, COMMAND_STOP, COMMAND_CAPABILITIES, COMMAND_WHAT_IS, type CommandFeature,
  liveCmdLang, type LangSwitch,
} from '@zubaan/shared';
import { formatLangTag } from '@zubaan/shared';
import { HelpCard } from '../ui/HelpCard.js';
import { recordLatency } from '../voice/latencyStats.js';

export const COMMAND_EVENT = 'zubaan:command-event';
export function emitCommandEvent(detail: Record<string, unknown>) {
  window.dispatchEvent(new CustomEvent(COMMAND_EVENT, { detail: { ...detail, at: performance.now() } }));
}

export interface CommandReply { handled: boolean; say?: string; forward?: string }
export const commandController: {
  handle: ((text: string, hasPending: boolean) => Promise<CommandReply>) | null;
} = { handle: null };

type NodeStatus = 'active' | 'ok' | 'wait' | 'fail' | 'skipped';
interface PlanNode { id: string; kind: 'heard' | 'understood' | 'step' | 'confirm' | 'done'; icon: string; label: string; status: NodeStatus; ms: number | null; detail?: string; tool?: string; args?: Record<string, unknown>; found?: string; startMs?: number }
type RobotState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'waiting' | 'done' | 'error';

interface Props {
  language: string;
  sessionState: string;
  pendingProposal: { id: number; readback_text?: string } | null;
  selectedName?: string | null;
  onExit: () => void;
  stopSpeech: () => void;
  navigateTo: (screen: string) => void;
  runBrainData: (data: any, text: string) => Promise<void>;
  /** App's existing module screen for the current step (moved into the right panel) */
  panelHostId: string;
  /** Input / reply / screen languages of the Command Center. */
  langs?: { input: string; reply: string; screen: string };
  /** 'live' = Gemini operates the app through tools; 'browser' = offline fallback (existing brain). */
  earMode?: string;
  onLangs?: (sw: LangSwitch) => void;
  /** Mic level source: the robot's glow follows it without re-rendering. */
  micSource?: { subscribeMicLevel: (fn: (level: number) => void) => () => void } | null;
}

export const CommandMode: React.FC<Props> = ({ language, sessionState, pendingProposal, selectedName, onExit, stopSpeech, navigateTo, runBrainData, panelHostId, langs, earMode, micSource }) => {
  const L = commandLang(language);
  // Screen language other than hi/en: machine-translated Command Center text (cached on the server), with a badge.
  const [uiText, setUiText] = useState<{ lang: string; strings: Record<string, string>; fallback: boolean } | null>(null);
  useEffect(() => {
    const sc = langs?.screen;
    if (!sc || sc === 'hi' || sc === 'en') { setUiText(null); return; }
    let alive = true;
    fetch(`/api/command/ui-text?lang=${encodeURIComponent(sc)}`).then((r) => r.json()).then((j) => { if (alive) setUiText(j); }).catch(() => {});
    return () => { alive = false; };
  }, [langs?.screen]);
  const T = (k: Parameters<typeof commandText>[1], v?: Record<string, string | number>) => {
    const s = uiText && !uiText.fallback ? uiText.strings?.[k] : undefined;
    return s ? s.replace(/\{(\w+)\}/g, (_, x) => String(v?.[x] ?? '')) : commandText(language, k, v);
  };
  const [nodes, setNodes] = useState<PlanNode[]>([]);
  const [transcript, setTranscript] = useState('');
  const [reply, setReply] = useState('');
  const [robot, setRobot] = useState<RobotState>('idle');
  const [detail, setDetail] = useState<PlanNode | CommandFeature | null>(null);
  const [lastKind, setLastKind] = useState<{ tools?: string[]; kind?: string } | null>(null);
  const heardAt = useRef<number>(0);
  const [lines, setLines] = useState<Array<{ who: 'owner' | 'zubaan'; text: string; lang: string; at: number }>>([]);
  const [note, setNote] = useState('');
  const turnOpen = useRef(false);
  const toolSeq = useRef(0);
  const robotRef = useRef<HTMLDivElement | null>(null);
  const addLine = (who: 'owner' | 'zubaan', text: string, lang: string) => setLines((ls) => [...ls, { who, text, lang, at: Date.now() }].slice(-50));
  const nodesRef = useRef<PlanNode[]>([]);
  const lastPlan = useRef<{ steps: any[]; results: any[]; text: string } | null>(null);
  const finalRef = useRef<RobotState | null>(null);
  const pendingRef = useRef(pendingProposal);
  pendingRef.current = pendingProposal;
  const setN = (f: (n: PlanNode[]) => PlanNode[]) => { nodesRef.current = f(nodesRef.current); setNodes(nodesRef.current); };
  const since = (at?: number) => Math.max(0, Math.round((at ?? performance.now()) - heardAt.current));

  // Real events from App's pipeline
  useEffect(() => {
    const on = async (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      const ms = since(d.at);
      if (d.type === 'plan') {
        const data = d.data || {};
        if (data.mode === 'not_understood') {
          setN((n) => n.map((x) => (x.kind === 'understood' ? { ...x, status: 'fail', ms } : x)));
          setRobot('waiting');
          return;
        }
        // a "haan"/"nahi" answered by the fast path is not a new plan: keep the circles and the waiting steps
        if (data.mode === 'fast_path') return;
        const steps: any[] = data.plan?.steps || [];
        lastPlan.current = { steps, results: data.execution?.results || [], text: d.text || '' };
        if (steps.length && heardAt.current) recordLatency('first-step', ms);
        setLastKind({ tools: steps.map((s) => s.tool) });
        setN((n) => [
          ...n.map((x) => (x.kind === 'understood' ? { ...x, status: 'ok' as NodeStatus, ms, detail: `${data.telemetry?.provider || data.mode} ${data.telemetry?.model || ''}`.trim() } : x)),
          ...steps.map((s, i) => { const sl = humanStepLabel(s.tool, s.args, false, language); return { id: `step-${i}`, kind: 'step' as const, icon: sl.icon, label: sl.label, status: 'active' as NodeStatus, ms: null, detail: JSON.stringify(s.args || {}), tool: s.tool, args: s.args }; }),
        ]);
      } else if (d.type === 'route') {
        setLastKind({ kind: d.intent });
        setN((n) => [
          ...n.map((x) => (x.kind === 'understood' ? { ...x, status: 'ok' as NodeStatus, ms, detail: 'classic' } : x)),
          (() => { const tool = String(d.intent || '').replace(/\./g, '_'); const sl = humanStepLabel(tool, d.args || {}, true, language); return { id: 'step-0', kind: 'step' as const, icon: sl.icon, label: sl.label.slice(0, 32), status: 'ok' as NodeStatus, ms, tool, args: d.args || {} }; })(),
        ]);
      } else if (d.type === 'step') {
        const r = d.result || {};
        const st: NodeStatus = r.skipped ? 'skipped' : r.proposal ? 'wait' : r.success === false ? 'fail' : 'ok';
        setN((n) => n.map((x) => (x.id === `step-${d.index}` ? { ...x, status: st, ms, label: st === 'ok' && x.tool ? humanStepLabel(x.tool, x.args, true, language).label : x.label } : x)));
      } else if (d.type === 'say') {
        setReply(String(d.text || ''));
      } else if (d.type === 'confirmed') {
        setN((n) => n.map((x) => (x.kind === 'confirm' ? { ...x, status: 'ok', ms } : x.status === 'wait' ? { ...x, status: 'ok' } : x)));
        // steps that waited behind the write: run them now through the same executor (it stops at any further write)
        const lp = lastPlan.current;
        const waiting = lp ? lp.steps.filter((_, i) => lp.results[i]?.skipped) : [];
        lastPlan.current = null;
        if (waiting.length) {
          try {
            const res = await fetch('/api/command/run-steps', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ steps: waiting, text: lp!.text, context: { language } }) });
            const data = await res.json();
            if (res.ok) {
              const offset = lp!.steps.length - waiting.length;
              (data.execution?.results || []).forEach((r: any, i: number) => {
                const st: NodeStatus = r.skipped ? 'skipped' : r.proposal ? 'wait' : r.success === false ? 'fail' : 'ok';
                setN((n) => n.map((x) => (x.id === `step-${offset + i}` ? { ...x, status: st, ms: since() } : x)));
              });
              await runBrainData(data, lp!.text);
            }
          } catch { /* the owner can say it again */ }
        }
        setN((n) => (n.some((x) => x.kind === 'done') ? n : [...n, { id: 'done', kind: 'done', icon: '✓', label: T('finished'), status: 'ok', ms: since() }]));
        finalRef.current = 'done';
        setRobot('done');
      } else if (d.type === 'rejected') {
        setN((n) => n.map((x) => (x.kind === 'confirm' ? { ...x, status: 'fail', ms } : x)));
        setRobot('idle');
      } else if (d.type === 'steps-done') {
        if (!pendingRef.current) {
          setN((n) => (n.some((x) => x.kind === 'done') || n.some((x) => x.status === 'wait') ? n : [...n, { id: 'done', kind: 'done', icon: '✓', label: T('finished'), status: 'ok', ms }]));
          finalRef.current = 'done';
          setRobot('done');
        }
      } else if (d.type === 'owner-line') {
        // Gemini Live tool mode: the owner's words as Gemini hears them. A new turn starts fresh circles.
        const text = String(d.text || '');
        if (!turnOpen.current) {
          turnOpen.current = true;
          heardAt.current = d.at ?? performance.now();
          if (!pendingRef.current) setN(() => [{ id: 'heard', kind: 'heard', icon: '👂', label: T('heard'), status: 'active', ms: null, detail: text }]);
          setNote('');
          finalRef.current = null;
          setRobot('listening');
        }
        setTranscript(text);
        if (d.final) {
          turnOpen.current = false;
          setN((n) => n.map((x) => (x.kind === 'heard' ? { ...x, status: 'ok', ms: x.ms ?? 0, detail: text } : x)));
          addLine('owner', text, String(d.lang || ''));
        }
      } else if (d.type === 'tool-start') {
        if (['nav_open', 'open_order', 'show_visual'].includes(String(d.name))) setPanelOpen(true);
        const sl = humanStepLabel(String(d.name), d.args || {}, false, language);
        const id = `tool-${++toolSeq.current}`;
        if (heardAt.current && !nodesRef.current.some((x) => x.kind === 'step')) recordLatency('first-step', ms);
        setN((n) => {
          let next = n.some((x) => x.kind === 'heard') ? n : [{ id: 'heard', kind: 'heard' as const, icon: '👂', label: T('heard'), status: 'ok' as NodeStatus, ms: 0, detail: String(d.heard || '') }, ...n];
          next = next.map((x) => (x.kind === 'heard' && x.status === 'active' ? { ...x, status: 'ok' as NodeStatus, ms } : x));
          if (!next.some((x) => x.kind === 'understood')) next = [...next, { id: 'understood', kind: 'understood' as const, icon: '🧠', label: T('understood'), status: 'ok' as NodeStatus, ms, detail: 'gemini-live tools' }];
          next = [...next, { id, kind: 'step' as const, icon: sl.icon, label: sl.label, status: 'active' as NodeStatus, ms: null, detail: `${d.name} ${JSON.stringify(d.args || {})}`, tool: String(d.name), args: d.args || {}, startMs: ms }];
          // at most 4 step circles (the plan limit): the oldest finished step makes room
          const steps = next.filter((x) => x.kind === 'step');
          if (steps.length > 4) next = next.filter((x) => x.id !== steps[0].id);
          return next;
        });
        setLastKind({ tools: [String(d.name)] });
        setRobot('thinking');
      } else if (d.type === 'tool-done') {
        const st: NodeStatus = d.proposal ? 'wait' : d.ok ? 'ok' : 'fail';
        setN((n) => {
          const last = [...n].reverse().find((x) => x.kind === 'step' && x.status === 'active');
          return last ? n.map((x) => (x.id === last.id ? { ...x, status: st, ms, found: d.say ? String(d.say) : x.found, label: st === 'ok' && x.tool ? humanStepLabel(x.tool, x.args, true, language).label : x.label, detail: `${x.detail || ''}${d.error ? ` — ${d.error}` : ''}` } : x)) : n;
        });
        if (d.say) setReply(String(d.say));
        if (!d.ok && !d.proposal && d.error) { finalRef.current = null; setRobot('error'); setNote(String(d.error)); }
      } else if (d.type === 'model-line') {
        setReply(String(d.text || ''));
        if (d.final) {
          addLine('zubaan', String(d.text || ''), String(d.lang || ''));
          if (!pendingRef.current && nodesRef.current.some((x) => x.kind === 'step') && !nodesRef.current.some((x) => x.status === 'active' || x.status === 'wait' || x.status === 'fail')) {
            setN((n) => (n.some((x) => x.kind === 'done') ? n : [...n, { id: 'done', kind: 'done', icon: '✓', label: T('finished'), status: 'ok', ms }]));
            finalRef.current = 'done';
            setRobot('done');
          }
        }
      } else if (d.type === 'language-guard') {
        setNote(L === 'en' ? 'Gemini began in English: cut, and the line is said in your reply language.' : 'Gemini ne English mein shuru kiya: roka, line aapki bhasha mein boli gayi.');
      } else if (d.type === 'number-guard') {
        setNote(L === 'en' ? 'A number was said differently: the line is repeated by the device voice.' : 'Ek number alag bola gaya: line device awaaz mein dobara.');
      } else if (d.type === 'stopped') {
        recordLatency('stop', Number(d.ms) || 0);
        setRobot('idle');
        setNote(`ruko: ${Math.round(Number(d.ms) || 0)} ms`);
      } else if (d.type === 'unclear') {
        setReply(T('unclearNoContext'));
        setRobot('waiting');
      } else if (d.type === 'error') {
        finalRef.current = 'error';
        setRobot('error');
        setReply(String(d.text || T('error')));
      }
    };
    window.addEventListener(COMMAND_EVENT, on);
    return () => window.removeEventListener(COMMAND_EVENT, on);
  }, [language, runBrainData]);

  // A read-back is waiting: the Pushti circle turns amber
  useEffect(() => {
    if (!pendingProposal) return;
    setN((n) => (n.some((x) => x.kind === 'confirm' && x.status === 'wait')
      ? n
      : [...n, { id: `confirm-${pendingProposal.id}`, kind: 'confirm', icon: '✋', label: T('confirm'), status: 'wait', ms: since(), detail: pendingProposal.readback_text }]));
    setRobot('waiting');
  }, [pendingProposal?.id]);

  // Robot follows the real session state
  useEffect(() => {
    if (sessionState === 'SPEAKING') setRobot('speaking');
    else if (sessionState === 'THINKING') setRobot('thinking');
    else if (pendingRef.current) setRobot('waiting');
    else if (sessionState === 'LISTENING') setRobot(finalRef.current || 'listening');
  }, [sessionState]);

  // The robot's glow follows the mic level (CSS variable, no re-render per frame)
  useEffect(() => {
    if (!micSource) return;
    return micSource.subscribeMicLevel((lvl) => { robotRef.current?.style.setProperty('--zc-mic', String(Math.min(1, Math.max(0, lvl)))); });
  }, [micSource]);

  // Pre-warm: voices, server config (and with it the Gemini connection on the server)
  useEffect(() => {
    try { window.speechSynthesis?.getVoices(); } catch { /* */ }
    void fetch('/api/config').catch(() => {});
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onExit(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onExit]);

  const featureByName = (said: string) => COMMAND_FEATURES.find((f) => f.names.includes(said) || f.label.hi.toLowerCase() === said || f.label.en.toLowerCase() === said);

  const handle = useCallback(async (text: string, hasPending: boolean): Promise<CommandReply> => {
    const said = text.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();
    heardAt.current = performance.now();
    finalRef.current = null;
    setTranscript(text);
    if (COMMAND_STOP.test(said)) { stopSpeech(); setRobot('idle'); return { handled: true, say: '' }; }
    if (COMMAND_EXIT.test(said)) { onExit(); return { handled: true, say: T('bye') }; }
    // a new command: fresh circles, starting with "Suna" (a reply to a pending write keeps the plan's circles)
    if (!hasPending) setN(() => [
      { id: 'heard', kind: 'heard', icon: '👂', label: T('heard'), status: 'ok', ms: 0, detail: text },
      { id: 'understood', kind: 'understood', icon: '🧠', label: T('understood'), status: 'active', ms: null },
    ]);
    setDetail(null);
    if (COMMAND_CAPABILITIES.test(said)) {
      setN((n) => n.map((x) => (x.kind === 'understood' ? { ...x, status: 'ok', ms: since() } : x)));
      const lines = COMMAND_FEATURES.filter((f) => f.verdict === 'working').map((f) => `${f.label[L]}: ${f.line[L]}`);
      return { handled: true, say: `${T('capabilitiesIntro')} ${lines.join(' ')}` };
    }
    if (COMMAND_WHAT_IS.test(said)) {
      const last = [...nodesRef.current].reverse().find((x) => x.kind !== 'heard' && x.kind !== 'understood');
      return { handled: true, say: last ? T('nodeDetail', { label: last.label, ms: last.ms ?? 0 }) : T('noNode') };
    }
    const f = featureByName(said);
    if (f) {
      setN((n) => n.map((x) => (x.kind === 'understood' ? { ...x, status: 'ok', ms: since() } : x)));
      if (f.verdict !== 'working') return { handled: true, say: T('greyed', { label: f.label[L], reason: f.reason?.[L] || '' }) };
      navigateTo(f.screen);
      setN((n) => [...n, { id: 'step-0', kind: 'step', icon: f.icon, label: f.label[L], status: 'ok', ms: since() }]);
      return { handled: true, say: T('featureOpen', { label: f.label[L] }) };
    }
    if (hasPending) {
      setRobot('thinking');
      try {
        const res = await fetch('/api/command/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reply: text, owner_id: 1 }) });
        if (res.status !== 409) {
          const j = await res.json();
          setN((n) => n.map((x) => (x.kind === 'confirm' ? { ...x, detail: `${x.detail || ''} — ${j.label?.intent} ${j.label?.confidence} (${j.source})` } : x)));
          const dcs = j.decision || { action: 'ask_again', reason: 'unclear' };
          if (dcs.action === 'confirm') return { handled: false, forward: 'haan' };
          if (dcs.action === 'reject') return { handled: false, forward: 'nahi' };
          if (dcs.action === 'change') return { handled: false, forward: dcs.text };
          setRobot('waiting');
          return { handled: true, say: T(`askAgain_${dcs.reason}` as any) };
        }
      } catch { /* fall through to the existing flow */ }
    }
    setRobot('thinking');
    return { handled: false };
  }, [language, onExit, stopSpeech, navigateTo]);

  useEffect(() => { commandController.handle = handle; return () => { commandController.handle = null; }; }, [handle]);

  const suggestions = commandSuggestions(lastKind, language);
  const say = (t: string) => { window.dispatchEvent(new CustomEvent('zubaan:command-say', { detail: { text: t } })); };
  // while a write waits for the owner's answer the robot stays amber
  const shownRobot: RobotState = pendingProposal ? 'waiting' : robot;
  // the orbit shows at most 4 circles (the latest); the timeline below lists every step with its time
  const orbit = nodes.slice(-4);
  const activeIdx = (() => { for (let i = orbit.length - 1; i >= 0; i--) if (orbit[i].status === 'active' || orbit[i].status === 'wait') return i; return orbit.length - 1; })();
  // 4 fixed slots on the diagonals: never two circles in one place, top and bottom stay free for the robot's label
  const SLOT = [-135, -45, 45, 135].map((d) => (d * Math.PI) / 180);
  const look: [number, number] = orbit.length && activeIdx >= 0 ? [Math.cos(SLOT[activeIdx]), Math.sin(SLOT[activeIdx])] : [0, 0];
  const [drawer, setDrawer] = useState(false);
  const [sheet, setSheet] = useState(false);
  // desktop: the result panel (about 35%) can be collapsed; the stage then takes the whole width
  const [panelOpen, setPanelOpen] = useState(true);
  const [allSteps, setAllSteps] = useState(false);
  // ring size follows the free stage size, so no circle is cut off (desktop, phone, help card open)
  const stageRef = useRef<HTMLElement | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);
  const [box, setBox] = useState({ rx: 250, ry: 210, scale: 1, small: false, w: 800, h: 400, robot: 260 });
  const sideLayout = React.useMemo(() => sideColumns(COMMAND_FEATURES.length, box.w, box.h, box.robot), [box.w, box.h, box.robot]);
  const featurePts = sideLayout ? sideLayout.pts : ellipsePoints(COMMAND_FEATURES.length, box.rx, box.ry);
  // circle size from the ring length: neighbours never touch (a 45° neighbour needs the chord × 0.7)
  const ringLen = Math.PI * (3 * (box.rx + box.ry) - Math.sqrt((3 * box.rx + box.ry) * (box.rx + 3 * box.ry)));
  const fSize = sideLayout ? sideLayout.size : Math.max(36, Math.min(88, Math.floor((ringLen / COMMAND_FEATURES.length) * 0.68)));
  const fLabel = fSize >= 64;
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const { width, height } = el.getBoundingClientRect();
      const small = width < 640;
      const half = small ? 34 : 44; // half a circle
      const ry = Math.max(70, Math.min(260, height / 2 - half - 4));
      const rx = Math.max(ry, Math.min(360, width / 2 - half - 4));
      // the robot: as big as the stage allows (label below it); on a phone, room is kept for the step circles at its sides
      // room under the robot for its label and the "say haan" chip; on a phone the idle features sit in rows above and below
      const rowS = phoneRowSize(COMMAND_FEATURES.length, width);
      const robot = Math.round(Math.max(110, small
        ? Math.min(height - 84 - 2 * (rowS + 10), width - 2 * (68 + 8) - 8)
        : Math.min(380, height - 84, width - 2 * 190)));
      setBox({ rx, ry, small, scale: Math.max(0.42, Math.min(1, (ry - 20) / 150)), w: width, h: height, robot });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // App's module screen (.zc-panel, fixed) is laid exactly over the right column (desktop) or the bottom sheet (phone)
  useEffect(() => {
    const el = asideRef.current;
    const root = document.documentElement;
    const place = () => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      root.style.setProperty('--zc-panel-top', `${Math.round(r.top)}px`);
      root.style.setProperty('--zc-panel-left', `${Math.round(r.left)}px`);
      root.style.setProperty('--zc-panel-width', `${Math.round(r.width)}px`);
      root.style.setProperty('--zc-panel-height', `${Math.round(r.height)}px`);
      root.dataset.zcSheet = sheet ? 'open' : 'closed';
      root.dataset.zcPanel = panelOpen ? 'open' : 'closed';
    };
    place();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
    if (el && ro) ro.observe(el);
    window.addEventListener('resize', place);
    return () => { ro?.disconnect(); window.removeEventListener('resize', place); };
  }, [sheet, panelOpen]);
  useEffect(() => () => { delete document.documentElement.dataset.zcSheet; delete document.documentElement.dataset.zcPanel; }, []);
  // phone: when a step opens a screen, raise the sheet once so the result is seen (the owner can hide it again)
  const sheetFor = useRef('');
  useEffect(() => {
    if (typeof window === 'undefined' || window.innerWidth >= 1024) return;
    const opened = [...nodes].reverse().find((n) => n.kind === 'step' && n.status === 'ok' && /^(nav_|order_open|read_)/.test(n.tool || ''));
    if (opened && sheetFor.current !== `${heardAt.current}:${opened.id}`) { sheetFor.current = `${heardAt.current}:${opened.id}`; setSheet(true); }
  }, [nodes]);
  const ownerLast = [...lines].reverse().find((l) => l.who === 'owner');
  const zubaanLast = [...lines].reverse().find((l) => l.who === 'zubaan');
  const caption = lines.slice(-2);
  const tag = (l: { lang: string }) => (l.lang ? <span className="mr-2 font-mono text-xs uppercase text-white/50">{l.lang}</span> : null);

  return (
    <div className="zc-root fixed inset-x-0 bottom-0 top-16 z-40 flex flex-col bg-[var(--z-bg,#0B0F14)] text-white" data-testid="command" data-robot={shownRobot}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-white/10 px-4 py-2 md:px-6">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-xl font-semibold tracking-tight md:text-2xl">{T('title')}</span>
          {langs && (
            <span className="rounded-full border border-white/15 px-3 py-1 font-mono text-xs uppercase tracking-wider text-white/70" data-testid="command-langs" title="input → reply · screen">
              {formatLangTag(langs)}
              {!['hi', 'en'].includes(langs.screen) && <span className="ml-2 text-amber-300 normal-case" data-testid="command-unreviewed">{uiText?.fallback ? `${liveCmdLang(langs.screen)?.name || langs.screen}: translation not available, English shown` : 'unreviewed translation'}</span>}
            </span>
          )}
          <span className="rounded-full border border-white/10 px-2 py-0.5 font-mono text-xs uppercase text-white/50" data-testid="command-engine">{earMode === 'live' ? 'gemini live · tools' : earMode === 'browser' ? 'offline · browser voice' : earMode === 'connecting' ? 'connecting…' : 'voice off'}</span>
        </div>
        <div className="zc-suggest flex flex-1 flex-wrap justify-end gap-2" data-testid="command-suggestions">
          {suggestions.map((s) => (
            <button key={s} type="button" data-voice="cmd-suggest" onClick={() => say(s)}
              className="rounded-full border border-teal-400/40 bg-teal-500/10 px-3 py-1.5 text-sm text-teal-50 hover:bg-teal-500/20">{s}</button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" data-voice="cmd-panel-toggle" data-testid="command-panel-toggle" onClick={() => setPanelOpen((o) => !o)} aria-pressed={panelOpen} className="zc-panel-toggle z-btn z-btn-secondary z-btn-sm">{panelOpen ? (L === 'en' ? 'Hide result ▸' : 'Natija chhupao ▸') : (L === 'en' ? '◂ Show result' : '◂ Natija dikhao')}</button>
          <button type="button" data-voice="cmd-sheet" data-testid="command-sheet-toggle" onClick={() => setSheet((s) => !s)} className="zc-sheet-toggle z-btn z-btn-secondary z-btn-sm">{sheet ? (L === 'en' ? 'Hide screen' : 'Screen chhupao') : (L === 'en' ? 'Show screen' : 'Screen dikhao')}</button>
          <button type="button" data-voice="cmd-transcript-open" data-testid="command-transcript-open" onClick={() => setDrawer(true)} className="z-btn z-btn-ghost z-btn-sm">{T('transcriptBtn')}</button>
          <button type="button" data-voice="cmd-exit" onClick={onExit} className="z-btn z-btn-secondary z-btn-sm">← {T('exit')}</button>
        </div>
      </header>

      <div className="zc-body flex min-h-0 flex-1">
        <div className={`zc-left flex min-w-0 flex-1 flex-col ${panelOpen ? 'lg:w-[65%] lg:flex-none' : ''}`}>
          <section ref={stageRef} className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden" data-testid="command-stage">
            {/* idle: every feature as a small circle; the ones that are not ready are greyed with a note */}
            {!orbit.length && COMMAND_FEATURES.map((f, i) => {
              const [fx, fy] = featurePts[i];
              const ready = f.verdict === 'working';
              return (
                <button key={f.id} type="button" data-voice="cmd-feature" data-testid="cmd-feature" data-feature={f.id} data-verdict={f.verdict}
                  onClick={() => setDetail(f)} title={ready ? f.line[L] : `${f.label[L]}: ${L === 'en' ? 'not ready yet' : 'abhi taiyaar nahi'}`}
                  style={{ transform: `translate(${fx}px, ${fy}px)`, width: fSize, height: fSize }}
                  className={`zc-feature absolute flex flex-col items-center justify-center rounded-full border text-center text-xs leading-tight ${ready ? 'border-teal-400/50 bg-teal-500/10 text-teal-50' : 'border-dashed border-white/25 bg-white/5 text-zinc-300 grayscale'}`}>
                  <span className={fSize >= 64 ? 'text-xl' : 'text-base'}>{f.icon}</span>
                  {fLabel ? <span className="line-clamp-2 max-w-full break-words px-1">{f.label[L]}</span> : <span className="sr-only">{f.label[L]}</span>}
                  {!ready && fLabel && fSize >= 80 && <span className="text-[12px] text-zinc-400">{L === 'en' ? 'not ready yet' : 'abhi nahi'}</span>}
                </button>
              );
            })}
            {/* live plan: at most 4 circles in fixed diagonal slots, a line from the robot to each */}
            {orbit.map((n, i) => {
              const cs = box.small ? 68 : 88;
              const x = Math.sign(Math.cos(SLOT[i])) * Math.min(box.w / 2 - cs / 2 - 4, box.robot / 2 + cs / 2 + 12);
              const y = Math.sign(Math.sin(SLOT[i])) * Math.min(box.h / 2 - cs / 2 - 4, Math.max(cs / 2 + 6, box.robot * 0.3));
              return (
                <React.Fragment key={n.id}>
                  <svg className="pointer-events-none absolute left-1/2 top-1/2 overflow-visible" width="1" height="1"><line x1="0" y1="0" x2={x} y2={y} className={`zc-link zc-${n.status}`} /></svg>
                  <button type="button" data-voice="cmd-orbit" data-testid="cmd-orbit" data-kind={n.kind} data-status={n.status} onClick={() => setDetail(n)}
                    style={{ transform: `translate(${x}px, ${y}px)` }}
                    className={`zc-node zc-${n.status} absolute flex flex-col items-center justify-center rounded-full border-2 text-center text-sm font-medium leading-tight ${box.small ? 'h-[68px] w-[68px] text-xs' : 'h-[88px] w-[88px]'}`}>
                    <span className={box.small ? 'text-base' : 'text-xl'}>{n.icon}</span>
                    <span className="line-clamp-2 max-w-full px-1">{n.label}</span>
                  </button>
                </React.Fragment>
              );
            })}
            <div ref={robotRef} className="relative z-10 flex flex-col items-center">
              <Robot state={shownRobot} label={T(shownRobot)} look={look} size={box.robot} />
              {pendingProposal && <span className="mt-2 rounded-full bg-amber-500/20 px-3 py-1 text-base text-amber-200" data-testid="command-say-haan">{L === 'en' ? 'Say "haan" to save' : '"Haan" boliye to save hoga'}</span>}
              {note && <span className="mt-2 max-w-sm text-center text-sm text-white/60" data-testid="command-note">{note}</span>}
              {langs && earMode !== 'live' && !['hi', 'en', 'kn', 'mr'].includes(langs.reply) && (
                <span className="mt-2 max-w-sm rounded bg-amber-500/15 px-3 py-1 text-center text-sm text-amber-200" data-testid="command-no-voice">voice not available for {liveCmdLang(langs.reply)?.name || langs.reply} — replies are shown as text</span>
              )}
            </div>
            {detail && (
              <div className="absolute bottom-3 left-1/2 z-20 w-[min(92%,32rem)] -translate-x-1/2 rounded-xl border border-white/15 bg-black/85 p-4 text-base" data-testid="command-detail">
                {'kind' in detail
                  ? <p><b>{detail.label}</b> — {detail.ms ?? 0} ms{detail.detail ? <><br /><span className="break-all text-sm text-white/70">{detail.detail}</span></> : null}</p>
                  : <p><b>{detail.icon} {detail.label[L]}</b> — {detail.line[L]}{detail.reason ? <><br /><span className="text-sm text-amber-300">{detail.reason[L]}</span></> : null}</p>}
                <button type="button" data-voice="cmd-detail-close" onClick={() => setDetail(null)} className="mt-2 text-sm text-white/60">✕</button>
              </div>
            )}
          </section>

          {/* "What I'm doing": one card per real step. DOM order stays chronological; CSS order shows the newest first.
              At most 6 (2 on a phone) are shown; older ones fold into "+N earlier". */}
          {nodes.length > 0 && (() => {
            const max = box.small ? 2 : 6;
            const hidden = allSteps ? 0 : Math.max(0, nodes.length - max);
            const chip = (st: NodeStatus) => st === 'ok' ? (L === 'en' ? 'done' : 'ho gaya') : st === 'fail' ? (L === 'en' ? 'failed' : 'nahi hua') : st === 'wait' ? (L === 'en' ? 'waiting for haan' : '"haan" ka intezaar') : st === 'skipped' ? (L === 'en' ? 'cancelled' : 'radd') : (L === 'en' ? 'running' : 'chal raha hai');
            return (
              <section className="zc-steps border-t border-white/10 px-4 py-2 md:px-6" data-testid="command-steps" aria-label={L === 'en' ? "What I'm doing" : 'Main kya kar rahi hoon'}>
                <div className="mb-1 flex items-center justify-between">
                  <h2 className="text-sm font-semibold uppercase tracking-wide text-white/70">{L === 'en' ? "What I'm doing" : 'Main kya kar rahi hoon'}</h2>
                  {(hidden > 0 || allSteps) && nodes.length > max && (
                    <button type="button" data-voice="cmd-steps-more" data-testid="command-steps-more" onClick={() => setAllSteps((a) => !a)} className="text-xs text-teal-200 underline">
                      {allSteps ? (L === 'en' ? 'Show fewer' : 'Kam dikhao') : (L === 'en' ? `+${hidden} earlier` : `+${hidden} pehle ke`)}
                    </button>
                  )}
                </div>
                <ol className={`zc-step-grid grid gap-2 ${box.small ? 'grid-cols-1' : 'grid-cols-2 xl:grid-cols-3'}`} data-testid="command-timeline">
                  {nodes.map((n, i) => (
                    <li key={n.id} style={{ order: nodes.length - i }} className={i < hidden ? 'hidden' : ''}>
                      <button type="button" data-voice="cmd-node" data-testid="cmd-node" data-kind={n.kind} data-status={n.status} onClick={() => setDetail(n)}
                        className={`zc-step zc-${n.status} flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left ${n.status === 'skipped' ? 'line-through opacity-60' : ''}`}>
                        <span className="text-xl leading-none" aria-hidden="true">{n.icon}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{n.label}</span>
                          {n.found && <code className="mt-0.5 block truncate font-mono text-xs text-teal-100/90" data-testid="cmd-node-found">{n.found}</code>}
                        </span>
                        <span className="flex flex-col items-end gap-0.5">
                          <span className={`zc-chip zc-chip-${n.status} rounded-full px-2 py-0.5 text-[11px]`} data-testid="cmd-node-state">{chip(n.status)}</span>
                          <span className="font-mono text-[11px] text-white/60">{n.ms != null ? `${((n.startMs != null ? n.ms - n.startMs : n.ms) / 1000).toFixed(1)} s` : '…'}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
            );
          })()}

          <div className="zc-help px-4 pt-2 md:px-6"><HelpCard screen="command" language={language} startClosed /></div>

          {/* caption strip above the pill: the last two lines; the owner muted, Zubaan bright; older lines fade */}
          <div className="zc-caption px-4 pt-2 md:px-6" data-testid="command-caption" aria-live="polite">
            <p className="sr-only">
              <span data-testid="command-transcript">{transcript || ownerLast?.text || ''}</span>
              <span data-testid="command-reply">{reply || zubaanLast?.text || ''}</span>
            </p>
            {caption.length === 0 && !transcript && !reply
              ? <p className="text-base text-white/50">{T('idle')}</p>
              : (caption.length ? caption : [{ who: 'owner' as const, text: transcript, lang: '' }, { who: 'zubaan' as const, text: reply, lang: '' }].filter((l) => l.text)).map((l, i, a) => (
                <p key={i} className={`zc-cap line-clamp-2 break-words text-base md:text-lg ${l.who === 'owner' ? 'text-white/60' : 'text-white'} ${i < a.length - 1 ? 'opacity-70' : ''}`}>
                  {tag(l)}{l.text}
                </p>
              ))}
          </div>
        </div>
        {/* right panel (65/35, collapsible): App's own module screen is laid over this box; on a phone it is a bottom sheet */}
        <aside ref={asideRef} id={panelHostId} className={`zc-aside ${sheet ? 'zc-aside-open' : ''} ${panelOpen ? '' : 'zc-aside-closed'}`} aria-hidden="true" />
      </div>

      {drawer && (
        <div className="fixed inset-0 z-[60] flex justify-end bg-black/50" data-testid="command-drawer" onClick={() => setDrawer(false)}>
          <div className="flex h-full w-[min(100%,28rem)] flex-col border-l border-white/10 bg-[var(--z-surface,#121821)] p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{T('transcript')}</h2>
              <button type="button" data-voice="cmd-transcript-close" onClick={() => setDrawer(false)} className="z-btn z-btn-ghost z-btn-sm">✕</button>
            </div>
            <ul className="flex-1 space-y-2 overflow-y-auto text-base" data-testid="command-lines">
              {lines.length === 0 && <li className="text-white/50">…</li>}
              {lines.map((l, i) => (
                <li key={i} className={l.who === 'owner' ? 'text-white/70' : 'text-white'}>
                  <span className={`mr-2 font-mono text-xs uppercase ${l.who === 'owner' ? 'text-white/50' : 'text-teal-300'}`}>{l.who === 'owner' ? (L === 'en' ? 'you' : 'aap') : 'zubaan'}{l.lang ? ` · ${l.lang}` : ''} · {new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                  {l.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};

/** Phone: the idle feature circles in one row above and one below the robot (icons; the name is read by a screen reader). */
function phoneRowSize(n: number, w: number): number { const perRow = Math.ceil(n / 2); return Math.max(32, Math.min(56, Math.floor((w - 16) / perRow) - 6)); }

/** Idle features beside the big robot: columns on both sides (desktop) or rows above and below (phone). Null = no room. */
function sideColumns(n: number, w: number, h: number, robot: number): { pts: Array<[number, number]>; size: number } | null {
  const half = Math.ceil(n / 2);
  const side = (w - robot) / 2 - 20; // free width on each side of the robot
  let best: { cols: number; size: number } | null = null;
  for (let cols = 1; cols <= 3; cols++) {
    const rows = Math.ceil(half / cols);
    const size = Math.floor(Math.min(88, (side / cols) * 0.86, (h / rows) * 0.86));
    if (!best || size > best.size) best = { cols, size };
  }
  const pts: Array<[number, number]> = [];
  if (best && best.size >= 52) {
    const { cols, size } = best; const rows = Math.ceil(half / cols); const gap = size * 1.14;
    for (let i = 0; i < n; i++) {
      const right = i >= half; const k = right ? i - half : i;
      const r = Math.floor(k / cols); const c = k % cols;
      const x0 = robot / 2 + 20 + size / 2 + c * gap; // first column hugs the robot
      pts.push([right ? x0 : -x0, (r - (rows - 1) / 2) * gap]);
    }
    return { pts, size };
  }
  // phone: one row above the robot, one below its label (the robot box is centred with a ~36 px label under the drawing)
  const size = phoneRowSize(n, w); const perRow = Math.ceil(n / 2); const gap = size + 6; const cy = -18;
  const top = cy - robot / 2 - 8 - size / 2; const bottom = cy + robot / 2 + 36 + 8 + size / 2;
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / perRow); const c = i % perRow;
    pts.push([(c - (perRow - 1) / 2) * gap, row === 0 ? top : bottom]);
  }
  return { pts, size };
}

/** n points on an ellipse at equal arc length (equal angles bunch up at the ends of a flat ellipse); starts at the top. */
function ellipsePoints(n: number, rx: number, ry: number): Array<[number, number]> {
  const S = 360; const pts: Array<[number, number]> = []; const len: number[] = [0];
  for (let i = 0; i <= S; i++) { const a = (i / S) * Math.PI * 2 - Math.PI / 2; pts.push([Math.cos(a) * rx, Math.sin(a) * ry]); if (i) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); }
  const total = len[S]; const out: Array<[number, number]> = []; let j = 0;
  for (let k = 0; k < n; k++) { const target = (k / n) * total; while (j < S && len[j + 1] < target) j++; out.push(pts[j]); }
  return out;
}

/** The robot: blinks, its eyes look toward the active step; rings show the state (CSS in index.css, reduced-motion respected). */
const Robot: React.FC<{ state: RobotState; label: string; look: [number, number]; size?: number }> = ({ state, label, look, size = 180 }) => (
  <div className={`zc-robot zc-robot-${state} relative z-10 flex flex-col items-center`} data-testid="command-robot" data-state={state}>
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <circle className="zc-halo" cx="60" cy="60" r="56" />
      <circle className="zc-ring" cx="60" cy="60" r="50" fill="none" strokeWidth="3" strokeDasharray="40 20" />
      <g className="zc-orbit"><circle cx="60" cy="6" r="4" className="zc-orbit-dot" /></g>
      <g className="zc-shake">
        <rect x="28" y="34" width="64" height="52" rx="16" className="zc-head" />
        <g className="zc-eyes" style={{ transform: `translate(${(look[0] * 4).toFixed(1)}px, ${(look[1] * 3).toFixed(1)}px)` }}>
          <circle cx="47" cy="58" r="6" className="zc-eye" />
          <circle cx="73" cy="58" r="6" className="zc-eye" />
        </g>
        <rect x="46" y="72" width="28" height="5" rx="2.5" className="zc-mouth" />
        <path d="M44 60 l10 10 l22 -22" className="zc-tick" fill="none" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="60" y1="34" x2="60" y2="22" stroke="currentColor" strokeWidth="3" />
        <circle cx="60" cy="19" r="4" className="zc-eye" />
      </g>
    </svg>
    <span className={`mt-1 font-medium ${size >= 260 ? 'text-2xl' : 'text-xl'}`} data-testid="command-robot-label">{label}</span>
  </div>
);
