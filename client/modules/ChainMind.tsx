import React, { useEffect, useState } from 'react';
import { useDataChanged } from '../voice/dataChanged.js';
import { linkUi } from '@zubaan/shared';
import { sayExample, getUiLang } from '@zubaan/shared';
import { tx } from '@zubaan/shared';

export const ChainMind: React.FC<{ language?: string; onOpenOrder?: (id: number) => void }> = ({ language, onOpenOrder }) => {
  const [dependencies, setDependencies] = useState<any[]>([]);
  const [commitments, setCommitments] = useState<any[]>([]);
  const [newDepName, setNewDepName] = useState('');
  const [newDepDate, setNewDepDate] = useState('');

  const refreshData = () => {
    fetch('/api/dependencies').then((r) => r.json()).then(setDependencies).catch(() => {});
    fetch('/api/commitments').then((r) => r.json()).then(setCommitments).catch(() => {});
  };

  useEffect(() => {
    refreshData();
  }, []);
  useDataChanged(refreshData);

  const markDelayed = (dep: any) => {
    fetch(`/api/dependencies/${dep.id}/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'delayed' }),
    }).then(refreshData);
  };

  const markArrived = (dep: any) => {
    fetch(`/api/dependencies/${dep.id}/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'arrived' }),
    }).then(refreshData);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDepName.trim()) return;
    fetch('/api/dependencies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newDepName, expected_date: newDepDate || null }),
    }).then(() => {
      setNewDepName('');
      setNewDepDate('');
      refreshData();
    });
  };

  const delayedDeps = dependencies.filter((d) => d.status === 'delayed');

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="bg-[#16213e] border border-[#0f3460] p-4 rounded-xl flex justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-white">{tx("ChainMind (Dependency & Risk Propagation)")}</h2>
          <p className="text-xs text-gray-400 mt-1">
            {tx("Jab part ya material late hota hai, unse jude sabhi customer orders par anumaan impact dekhein.")}
          </p>
        </div>
        <div className="text-xs bg-[#1a1a2e] px-3 py-1.5 rounded border border-[#0f3460] text-[#e94560] font-mono">
          {tx("Delayed:")}{' '}{delayedDeps.length}
        </div>
      </div>

      {/* Voice command hints */}
      <div className="bg-[#16213e] border border-[#0f3460] p-3 rounded-xl flex items-center justify-between text-xs text-gray-300">
        <span className="font-semibold text-[#e94560]">{tx("Bolo (Voice commands):")}</span>
        <span>"{sayExample("brake pad nahi aaya", getUiLang())}"</span>
        <span>"{sayExample("Rahul ki bike ke liye brake pad chahiye", getUiLang())}"</span>
        <span>"{sayExample("brake pad Friday tak aayega", getUiLang())}"</span>
      </div>

      {/* Delayed Impact Alert */}
      {delayedDeps.length > 0 && (
        <div className="bg-red-950/40 border border-red-500/50 p-4 rounded-xl space-y-2">
          <h3 className="text-sm font-bold text-red-400">{tx("At-Risk Orders (Chain Propagation)")}</h3>
          <p className="text-xs text-gray-300">
            {tx("Yeh parts delay hain:")}{' '}<span className="font-bold text-white">{delayedDeps.map((d) => d.name).join(', ')}</span>.
          </p>
          <div className="pt-2 divide-y divide-red-900/50">
            {commitments.slice(0, 3).map((c) => (
              <div key={c.id} className="py-2 flex justify-between items-center text-xs">
                <div>
                  <span className="font-semibold text-white">{c.customer_name}</span>
                  <span className="text-gray-400 ml-2">({c.item || 'Order'})</span>
                </div>
                <div className="flex gap-2">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `${c.customer_name} ji, part late hone ke kaaran order thoda delay ho sakta hai. Theek hai?`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    data-voice="cm-send-whatsapp"
                    className="px-2.5 py-1 bg-[#0f3460] hover:bg-[#1a3a60] text-gray-200 rounded text-xs"
                  >
                    {tx("WhatsApp Message Link")}
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Dependency List & Manual Add */}
      <div className="bg-[#16213e] border border-[#0f3460] rounded-xl p-5 space-y-4">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-white text-sm">{tx("Parts & Dependencies List")}</h3>
        </div>

        <form onSubmit={handleCreate} className="flex gap-2 text-xs">
          <input
            type="text"
            value={newDepName}
            onChange={(e) => setNewDepName(e.target.value)}
            data-voice="cm-input-name"
            placeholder={tx("Part / Material Name (e.g., Brake pad)")}
            className="flex-1 bg-[#1a1a2e] border border-[#0f3460] px-3 py-2 rounded text-white outline-none focus:border-[#e94560]"
          />
          <input
            type="text"
            value={newDepDate}
            onChange={(e) => setNewDepDate(e.target.value)}
            data-voice="cm-input-date"
            placeholder={tx("Expected Date (YYYY-MM-DD)")}
            className="w-48 bg-[#1a1a2e] border border-[#0f3460] px-3 py-2 rounded text-white outline-none focus:border-[#e94560]"
          />
          <button type="submit" data-voice="cm-link" className="px-4 py-2 bg-[#e94560] text-white font-bold rounded">
            {tx("Add")}
          </button>
        </form>

        <div className="divide-y divide-[#0f3460]">
          {dependencies.map((d) => (
            <div key={d.id} className="py-3 flex justify-between items-center text-xs">
              <div>
                <span className="font-bold text-white text-sm">{d.name}</span>
                <span className="text-gray-400 block mt-0.5">
                  {tx("Expected:")}{' '}{d.expected_date || 'N/A'} • Supplier: {d.supplier || 'Local'}
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-1 text-xs" data-testid="cm-affected-orders">
                  <span className="text-gray-500">{linkUi(language, 'affects')}:</span>
                  {(d.affected_orders || []).length === 0 ? (
                    <span className="text-gray-500 italic">{linkUi(language, 'notLinked')}</span>
                  ) : (
                    (d.affected_orders || []).map((o: any) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => onOpenOrder?.(o.id)}
                        data-voice="cm-open-row"
                        className="px-1.5 py-0.5 rounded bg-[#262626] hover:bg-[#333333] text-zinc-200"
                      >
                        {o.customer_name} →
                      </button>
                    ))
                  )}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded uppercase text-xs font-bold ${
                    d.status === 'delayed'
                      ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                      : d.status === 'arrived'
                      ? 'bg-green-500/20 text-green-400 border border-green-500/40'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  }`}
                >
                  {d.status}
                </span>
                {d.status !== 'delayed' && (
                  <button
                    onClick={() => markDelayed(d)}
                    data-voice="cm-delay"
                    className="px-2 py-1 bg-red-900/40 hover:bg-red-800/60 text-red-300 rounded"
                  >
                    {tx("Mark Delayed")}
                  </button>
                )}
                {d.status !== 'arrived' && (
                  <button
                    onClick={() => markArrived(d)}
                    data-voice="cm-update"
                    className="px-2 py-1 bg-green-900/40 hover:bg-green-800/60 text-green-300 rounded"
                  >
                    {tx("Mark Arrived")}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
