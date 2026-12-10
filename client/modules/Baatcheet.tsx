// client/modules/Baatcheet.tsx — Baatcheet Slip screen (Apni Bhasha, hi/en)
import React, { useEffect, useState, useCallback } from 'react';

interface SlipRow {
  commitment_id: number;
  customer_name: string;
  item: string | null;
  status: string;
  balance: number;
  total_amount: number;
  last_kind: string;
  last_text: string;
  last_actor: string;
  last_at: string;
  message_count: number;
}

interface SlipMessage {
  id: number;
  actor: string;
  kind: string;
  original_text: string;
  original_lang: string;
  text_hi: string;
  text_en: string;
  translation_method: string;
  audio_recording_id: number | null;
  event_id: number | null;
  created_at: string;
}

interface SearchHit {
  slip_message_id: number;
  commitment_id: number;
  customer_name: string;
  item: string | null;
  actor: string;
  kind: string;
  matched_text: string;
  matched_lang: string;
  snippet: string;
  created_at: string;
}

const STR = {
  hi: {
    title: 'बातचीत — हर ऑर्डर की एक searchable slip',
    searchPlaceholder: 'खोजें: नाम, शब्द, रकम…',
    search: 'खोजें',
    empty: 'अभी कोई slip नहीं — ऑर्डर confirm करते ही बनती है',
    messages: 'संदेश',
    verify: 'timestamped record that supports a claim',
    original: 'मूल',
    translated: 'अनुवाद',
    automatic: 'अनुवाद (automatic)',
    noTranslation: 'अनुवाद उपलब्ध नहीं',
    back: '← सभी slips',
    customer: 'ग्राहक',
    lastReply: 'आखिरी जवाब',
    play: '',
    matchedIn: 'मिले:',
    openSlip: 'स्लिप खोलें',
    loading: 'लोड हो रहा है…',
    kindLabels: {
      order_summary: 'ऑर्डर सारांश', reply: 'जवाब', note: 'नोट',
      payment: 'पेमेंट', date_change: 'तारीख बदली', dispute: 'आपत्ति', system: 'सिस्टम',
    } as Record<string, string>,
    actorLabels: { owner: 'आप', customer: 'ग्राहक', system: 'सिस्टम' } as Record<string, string>,
  },
  en: {
    title: 'Baatcheet — one searchable slip per order',
    searchPlaceholder: 'Search: name, word, amount…',
    search: 'Search',
    empty: 'No slips yet — a slip is created when an order is confirmed',
    messages: 'messages',
    verify: 'timestamped record that supports a claim',
    original: 'Original',
    translated: 'Translation',
    automatic: 'Translation (automatic)',
    noTranslation: 'Translation not available',
    back: '← All slips',
    customer: 'Customer',
    lastReply: 'Last reply',
    play: '',
    matchedIn: 'Matched in:',
    openSlip: 'Open slip',
    loading: 'Loading…',
    kindLabels: {
      order_summary: 'Order summary', reply: 'Reply', note: 'Note',
      payment: 'Payment', date_change: 'Date change', dispute: 'Dispute', system: 'System',
    } as Record<string, string>,
    actorLabels: { owner: 'You', customer: 'Customer', system: 'System' } as Record<string, string>,
  },
};

function fmtTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

export const Baatcheet: React.FC<{ language?: string; focusCommitmentId?: number | null; onFocusHandled?: () => void }> = ({
  language = 'hi-IN',
  focusCommitmentId,
  onFocusHandled,
}) => {
  const lang: 'hi' | 'en' = String(language).toLowerCase().startsWith('en') ? 'en' : 'hi';
  const s = STR[lang];

  const [slips, setSlips] = useState<SlipRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [showOriginal, setShowOriginal] = useState<Record<number, boolean>>({});

  const loadSlips = useCallback(() => {
    setLoading(true);
    fetch('/api/slips?owner_id=1')
      .then((r) => r.json())
      .then((j) => setSlips(j.slips || []))
      .catch(() => setSlips([]))
      .finally(() => setLoading(false));
  }, []);

  const loadDetail = useCallback((id: number) => {
    setDetailLoading(true);
    fetch(`/api/slips/${id}?owner_id=1`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setDetail(j))
      .catch(() => setDetail(null))
      .finally(() => setDetailLoading(false));
  }, []);

  useEffect(() => { loadSlips(); }, [loadSlips]);

  useEffect(() => {
    if (focusCommitmentId) {
      setSelected(focusCommitmentId);
      loadDetail(focusCommitmentId);
      onFocusHandled?.();
    }
  }, [focusCommitmentId, loadDetail, onFocusHandled]);

  useEffect(() => {
    if (selected != null) loadDetail(selected);
  }, [selected, loadDetail]);

  const doSearch = () => {
    const q = query.trim();
    if (!q) { setHits(null); return; }
    setSearching(true);
    fetch(`/api/slips/search?owner_id=1&q=${encodeURIComponent(q)}`)
      .then((r) => r.json())
      .then((j) => setHits(j.hits || []))
      .catch(() => setHits([]))
      .finally(() => setSearching(false));
  };

  const openHit = (h: SearchHit) => {
    setQuery('');
    setHits(null);
    setSelected(h.commitment_id);
  };

  const msgText = (m: SlipMessage): string => {
    const showOrig = showOriginal[m.id];
    if (showOrig) return m.original_text;
    const primary = lang === 'en' ? (m.text_en || m.text_hi) : (m.text_hi || m.text_en);
    return primary || m.original_text;
  };

  const audioFor = (recId: number | null): string | null => {
    if (!recId || !detail?.recordings) return null;
    const rec = detail.recordings.find((r: any) => r.id === recId);
    return rec ? `/api/audio/${rec.sha256}` : null;
  };

  // ── Slip detail view ──
  if (selected != null) {
    const comm = detail?.commitment;
    const messages: SlipMessage[] = detail?.messages || [];
    return (
      <div className="space-y-4" data-voice="bc-slip-detail">
        <div className="flex items-center justify-between">
          <button
            onClick={() => { setSelected(null); setDetail(null); }}
            data-voice="bc-back"
            className="text-xs font-mono text-gray-400 hover:text-white flex items-center gap-1.5"
          >
            {s.back}
          </button>
          {comm && (
            <span className="text-sm font-semibold text-white">{comm.customer_name} — {comm.item || ''}</span>
          )}
        </div>

        {detail?.verify && (
          <div className="text-xs font-mono text-gray-500 border border-zinc-800 rounded-lg px-3 py-2">
            {s.verify}{detail.verify.last_hash ? ` · hash ${String(detail.verify.last_hash).slice(0, 12)}… v${detail.verify.last_version}` : ''}
          </div>
        )}

        {detailLoading && <p className="text-xs text-gray-500">{s.loading}</p>}

        <div className="space-y-3">
          {messages.map((m) => {
            const isCustomer = m.actor === 'customer';
            const orig = showOriginal[m.id];
            const otherText = orig
              ? (lang === 'en' ? (m.text_en || '') : (m.text_hi || ''))
              : (lang === 'en' ? (m.text_hi || '') : (m.text_en || ''));
            const audio = audioFor(m.audio_recording_id);
            return (
              <div key={m.id} className={`flex ${isCustomer ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${isCustomer ? 'bg-[#0f3460] text-white' : 'bg-zinc-800 text-gray-100'}`}>
                  <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-gray-400 mb-1">
                    <span>{s.actorLabels[m.actor] || m.actor}</span>
                    <span>·</span>
                    <span>{s.kindLabels[m.kind] || m.kind}</span>
                    <span>·</span>
                    <span>{fmtTime(m.created_at)}</span>
                  </div>
                  <p className="whitespace-pre-wrap">{msgText(m)}</p>
                  {m.translation_method === 'llm' && !orig && (
                    <p className="text-xs text-amber-400/80 mt-1">{s.automatic}</p>
                  )}
                  {orig && otherText && (
                    <p className="text-xs text-gray-400 mt-1 border-t border-white/10 pt-1">{otherText}</p>
                  )}
                  {!orig && !otherText && m.translation_method === 'none' && m.original_lang !== (lang === 'en' ? 'en' : 'hi') && (
                    <p className="text-xs text-gray-500 mt-1">{s.noTranslation}</p>
                  )}
                  <div className="flex items-center gap-2 mt-2">
                    <button
                      onClick={() => setShowOriginal((p) => ({ ...p, [m.id]: !p[m.id] }))}
                      data-voice="bc-msg-lang"
                      data-msg-id={m.id}
                      className="text-xs px-2 py-0.5 rounded bg-black/30 text-gray-300 hover:text-white"
                    >
                      {orig ? `${s.translated} ⇄` : `${s.original} ⇄`}
                    </button>
                    {audio && (
                      <audio controls preload="none" src={audio} className="h-7 w-40" data-voice="bc-play-audio" />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {!detailLoading && messages.length === 0 && (
            <p className="text-xs text-gray-500 text-center py-6">{s.empty}</p>
          )}
        </div>
      </div>
    );
  }

  // ── List view ──
  return (
    <div className="space-y-4" data-voice="bc-slip-list">
      <div>
        <h2 className="text-lg font-semibold text-white">{s.title}</h2>
      </div>

      <div className="flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') doSearch(); }}
          placeholder={s.searchPlaceholder}
          data-voice="bc-search"
          className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500"
        />
        <button
          onClick={doSearch}
          data-voice="bc-search"
          className="px-4 py-2 bg-[#0f3460] hover:bg-[#1a4a7a] text-white text-sm font-semibold rounded-lg"
        >
          {searching ? '…' : s.search}
        </button>
      </div>

      {hits !== null && (
        <div className="space-y-2">
          <p className="text-xs text-gray-400">{hits.length} {lang === 'en' ? 'results' : 'परिणाम'}</p>
          {hits.map((h) => (
            <button
              key={h.slip_message_id}
              onClick={() => openHit(h)}
              data-voice="bc-open-slip"
              className="w-full text-left bg-zinc-900 border border-zinc-800 hover:border-[#0f3460] rounded-xl p-3"
            >
              <div className="flex justify-between text-xs text-gray-400">
                <span className="font-semibold text-white">{h.customer_name}{h.item ? ` — ${h.item}` : ''}</span>
                <span>{fmtTime(h.created_at)}</span>
              </div>
              <p className="text-sm text-gray-200 mt-1">{h.snippet}</p>
              <p className="text-xs text-gray-500 mt-1">
                {s.matchedIn} {h.matched_lang === 'hi' ? 'हिन्दी' : h.matched_lang === 'en' ? 'English' : 'मूल'} · {s.kindLabels[h.kind] || h.kind}
              </p>
            </button>
          ))}
          {hits.length === 0 && <p className="text-xs text-gray-500">{s.empty}</p>}
        </div>
      )}

      {hits === null && (
        <div className="space-y-2">
          {loading && <p className="text-xs text-gray-500">{s.loading}</p>}
          {!loading && slips.length === 0 && <p className="text-xs text-gray-500">{s.empty}</p>}
          {slips.map((row) => (
            <button
              key={row.commitment_id}
              onClick={() => setSelected(row.commitment_id)}
              data-voice="bc-open-slip"
              className="w-full text-left bg-zinc-900 border border-zinc-800 hover:border-[#0f3460] rounded-xl p-4"
            >
              <div className="flex justify-between items-start">
                <div>
                  <p className="font-semibold text-white">{row.customer_name}{row.item ? ` — ${row.item}` : ''}</p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {s.actorLabels[row.last_actor] || row.last_actor} · {fmtTime(row.last_at)} · {row.message_count} {s.messages}
                  </p>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded ${row.status === 'acknowledged' ? 'bg-emerald-900/60 text-emerald-300' : row.status === 'disputed' ? 'bg-red-900/60 text-red-300' : 'bg-zinc-800 text-gray-400'}`}>
                  {row.status}
                </span>
              </div>
              <p className="text-sm text-gray-300 mt-2 line-clamp-2">{row.last_text}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
