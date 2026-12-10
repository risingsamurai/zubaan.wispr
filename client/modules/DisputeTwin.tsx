import React, { useCallback, useEffect, useState } from 'react';
import { useDataChanged } from '../voice/dataChanged.js';
import { linkUi } from '@zubaan/shared';
import { sayExample, getUiLang } from '@zubaan/shared';
import { tx } from '@zubaan/shared';

function versionRows(json: string | null | undefined): Array<[string, string]> {
  try {
    const v = JSON.parse(json || '{}');
    return Object.entries(v).filter(([, x]) => x !== null && x !== '' && typeof x !== 'object').map(([k, x]) => [k.replace(/_/g, ' '), String(x)]);
  } catch { return []; }
}

export const DisputeTwin: React.FC<{ language?: string; onOpenOrder?: (id: number) => void }> = ({ language, onOpenOrder }) => {
  const [disputes, setDisputes] = useState<any[]>([]);
  const [selectedDispute, setSelectedDispute] = useState<any | null>(null);

  const refresh = useCallback(() => {
    fetch('/api/disputes')
      .then((r) => r.json())
      .then((d) => {
        setDisputes(d || []);
        // keep the case the owner is looking at; otherwise show the newest
        setSelectedDispute((cur: any) => (cur && (d || []).find((x: any) => x.id === cur.id)) || (d && d.length > 0 ? d[0] : null));
      })
      .catch(() => {});
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useDataChanged(refresh);

  const closeDispute = (id: number) => {
    fetch(`/api/disputes/${id}/close`, { method: 'POST' }).then(() => {
      fetch('/api/disputes').then((r) => r.json()).then(setDisputes);
      setSelectedDispute(null);
    });
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="bg-[#16213e] border border-[#0f3460] p-4 rounded-xl flex justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-white">{tx("DisputeTwin (Version Conflict & Resolution)")}</h2>
          <p className="text-xs text-gray-400 mt-1">
            {tx("Zubaan kabhi faisla nahi karta ki kaun sahi hai — dono accounts aamne-saamne dikhata hai.")}
          </p>
        </div>
        <span className="text-xs bg-[#1a1a2e] px-3 py-1.5 rounded border border-[#0f3460] text-amber-400 font-mono">
          {tx("Open:")}{' '}{disputes.filter((d) => d.status === 'open').length}
        </span>
      </div>

      <div className="bg-[#16213e] border border-[#0f3460] p-3 rounded-xl flex items-center justify-between text-xs text-gray-300">
        <span className="font-semibold text-[#e94560]">{tx("Bolo (Voice commands):")}</span>
        <span>"{sayExample("Gupta ji ka dispute dikhao", getUiLang())}"</span>
        <span>"{sayExample("resolution propose karo", getUiLang())}"</span>
        <span>"{sayExample("dispute band karo", getUiLang())}"</span>
      </div>

      {disputes.length === 0 ? (
        <div className="bg-[#16213e] border border-[#0f3460] p-8 text-center rounded-xl text-gray-400 text-sm">
          {tx("Koi active dispute nahi hai. Sabhi commitments par dono paksh sehmat hain.")}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Dispute List */}
          <div className="bg-[#16213e] border border-[#0f3460] rounded-xl p-4 space-y-2">
            <span className="text-xs text-gray-400 uppercase font-bold">{tx("Dispute Cases")}</span>
            {disputes.map((d) => (
              <button
                key={d.id}
                onClick={() => setSelectedDispute(d)}
                data-voice="dt-select-case"
                className={`w-full text-left p-3 rounded-lg border text-xs transition ${
                  selectedDispute?.id === d.id
                    ? 'bg-[#0f3460] border-[#e94560] text-white'
                    : 'bg-[#1a1a2e] border-[#0f3460] text-gray-300'
                }`}
              >
                <div className="font-bold">{d.customer_name || `Commitment #${d.commitment_id}`}</div>
                <div className="text-xs text-gray-400 mt-1">{tx("Status:")}{' '}{d.status}</div>
              </button>
            ))}
          </div>

          {/* Side-by-Side Comparison */}
          {selectedDispute && (
            <div className="md:col-span-2 bg-[#16213e] border border-[#0f3460] rounded-xl p-5 space-y-4">
              <div className="flex justify-between items-center pb-3 border-b border-[#0f3460]">
                <h3 className="font-bold text-white text-sm">
                  {tx("Side-by-Side Account:")}{' '}{selectedDispute.customer_name}
                </h3>
                <span className="text-xs px-2 py-0.5 rounded bg-red-950 text-red-300 border border-red-500/40 uppercase">
                  {selectedDispute.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {/* Owner's Version */}
                <div className="p-3 bg-[#1a1a2e] border border-[#0f3460] rounded-lg space-y-2 text-xs">
                  <span className="font-bold text-blue-400 uppercase tracking-wider block">
                    {linkUi(language, 'ownerVersion')}
                  </span>
                  <dl className="text-xs text-gray-300 space-y-0.5" data-testid="dt-owner-version">
                    {versionRows(selectedDispute.owner_version_json).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2"><dt className="text-gray-500 capitalize">{k}</dt><dd className="font-mono text-right">{v}</dd></div>
                    ))}
                  </dl>
                </div>

                {/* Customer's Version */}
                <div className="p-3 bg-[#1a1a2e] border border-[#0f3460] rounded-lg space-y-2 text-xs">
                  <span className="font-bold text-amber-400 uppercase tracking-wider block">
                    {linkUi(language, 'customerVersion')}
                  </span>
                  <dl className="text-xs text-gray-300 space-y-0.5" data-testid="dt-customer-version">
                    {versionRows(selectedDispute.customer_version_json).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2"><dt className="text-gray-500 capitalize">{k}</dt><dd className="font-mono text-right">{v}</dd></div>
                    ))}
                  </dl>
                </div>
              </div>

              <div className="pt-2 flex justify-between items-center text-xs">
                <span className="flex gap-3 items-center">
                {selectedDispute.guest_token && (
                  <a
                    href={`/c/${selectedDispute.guest_token}`}
                    target="_blank"
                    rel="noreferrer"
                    data-voice="dt-guest-link"
                    className="text-[#e94560] hover:underline"
                  >
                    {linkUi(language, 'customerLink')} →
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onOpenOrder?.(selectedDispute.commitment_id)}
                  data-voice="dt-open-order"
                  className="px-3 py-1 bg-[#262626] hover:bg-[#333333] text-zinc-200 rounded"
                >
                  {linkUi(language, 'openOrder')} →
                </button>
                </span>
                <button
                  onClick={() => closeDispute(selectedDispute.id)}
                  data-voice="dt-close"
                  className="px-3 py-1.5 bg-[#2ecc71] hover:bg-[#27ae60] text-white font-bold rounded"
                >
                  {tx("Dispute Band Karo (Resolve)")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
