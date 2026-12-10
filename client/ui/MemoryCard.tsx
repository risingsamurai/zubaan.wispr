// client/ui/MemoryCard.tsx — what Zubaan remembers, in the Command Center. Read only here: "Forget" only asks the
// server for a memory.forget PROPOSAL; the entry is removed after the owner's "haan" through the existing gate.
// Memory only suggests or finds; nothing here fills an order, amount or date.
import React, { useCallback, useEffect, useState } from 'react';
import { Icon } from './Icon.js';
import { useDataChanged } from '../voice/dataChanged.js';

export const PRESENT_PROPOSAL_EVENT = 'zubaan:present-proposal';

interface MemoryRow { id: number; kind: string; subject: string; value: string; source: 'learned' | 'told'; evidence_count: number }

const KIND: Record<string, { en: string; hi: string }> = {
  customer_alias: { en: 'NICKNAME', hi: 'DOOSRA NAAM' },
  usual_item: { en: 'USUAL ITEM', hi: 'AKSAR' },
  habit: { en: 'HABIT', hi: 'AADAT' },
  preference: { en: 'LIKES', hi: 'PASAND' },
  note: { en: 'NOTE', hi: 'NOTE' },
};

export const MemoryCard: React.FC<{ language: string }> = ({ language }) => {
  const en = String(language).startsWith('en');
  const [rows, setRows] = useState<MemoryRow[]>([]);
  const [open, setOpen] = useState(true);
  const [err, setErr] = useState('');
  const load = useCallback(() => {
    fetch('/api/memory?owner_id=1').then((r) => r.json()).then((d) => setRows(Array.isArray(d.items) ? d.items : [])).catch(() => setRows([]));
  }, []);
  useEffect(load, [load]);
  useDataChanged(load);

  const forget = async (id: number) => {
    setErr('');
    try {
      const r = await fetch('/api/memory/forget-proposal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ owner_id: 1, id, language }) });
      const d = await r.json();
      if (!r.ok || !d.proposal) { setErr(d.message || (en ? 'Could not ask to forget.' : 'Bhoolne ka sawaal nahi bana.')); return; }
      window.dispatchEvent(new CustomEvent(PRESENT_PROPOSAL_EVENT, { detail: d.proposal }));
    } catch {
      setErr(en ? 'Server not reachable. Try again.' : 'Server nahi mila. Phir koshish karein.');
    }
  };

  return (
    <section className="zc-visual zc-memory" data-testid="command-memory" aria-label={en ? 'Memory' : 'Yaad'}>
      <header className="zc-brain-head">
        <span className="zc-brain-title"><Icon name="info" size={14} />{en ? 'MEMORY' : 'YAAD'}</span>
        <span className="zc-vsrc">{en ? `${rows.length} entries · suggests only` : `${rows.length} baatein · sirf sujhaav`}</span>
        <button type="button" className="zc-ghost zc-ghost-sm ml-auto" data-voice="cmd-memory-toggle" data-testid="memory-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? (en ? 'Hide' : 'Chhupao') : (en ? 'Show' : 'Dikhao')}</button>
      </header>
      {open && (rows.length === 0
        ? <p className="zc-vempty">{en ? 'Nothing remembered yet. Say "remember that ..."' : 'Abhi kuch yaad nahi. Boliye "yaad rakho ..."'}</p>
        : (
          <ul className="zc-mlist">
            {rows.slice(0, 8).map((m) => (
              <li key={m.id} data-testid="memory-item" data-source={m.source} data-kind={m.kind}>
                <span className="zc-mkind">{(KIND[m.kind] || KIND.note)[en ? 'en' : 'hi']}</span>
                <span className="zc-mtext"><b>{m.subject}</b> {m.value}</span>
                <span className="zc-msrc">{m.source === 'told' ? (en ? 'told' : 'bataya') : (en ? `learned ×${m.evidence_count}` : `seekha ×${m.evidence_count}`)}</span>
                <button type="button" className="zc-ghost zc-ghost-sm" data-voice={`cmd-memory-forget-${m.id}`} data-testid="memory-forget" onClick={() => void forget(m.id)}>{en ? 'Forget' : 'Bhoolo'}</button>
              </li>
            ))}
          </ul>
        ))}
      {err && <p className="zc-vempty" role="alert">{err}</p>}
    </section>
  );
};
