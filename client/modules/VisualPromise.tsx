import React, { useCallback, useEffect, useState } from 'react';
import { linkUi } from '@zubaan/shared';
import { sayExample, getUiLang } from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';
import { tx } from '@zubaan/shared';

export const VisualPromise: React.FC<{ language?: string; onOpenOrder?: (id: number) => void }> = ({ language, onOpenOrder }) => {
  const [specs, setSpecs] = useState<any[]>([]);

  const refresh = useCallback(() => {
    fetch('/api/specs')
      .then((r) => r.json())
      .then(setSpecs)
      .catch(() => {});
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useDataChanged(refresh);

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="bg-[#16213e] border border-[#0f3460] p-4 rounded-xl flex justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-white">{tx("VisualPromise (Design & Spec Agreement)")}</h2>
          <p className="text-xs text-gray-400 mt-1">
            {tx("Kaam shuru karne se pehle colour, cut, aur finish par grahak se aawaz dwara pushti.")}
          </p>
        </div>
      </div>

      <div className="bg-[#16213e] border border-[#0f3460] p-3 rounded-xl flex items-center justify-between text-xs text-gray-300">
        <span className="font-semibold text-[#e94560]">{tx("Bolo (Voice commands):")}</span>
        <span>"{sayExample("Kurte ka collar round, sleeve full, colour blue", getUiLang())}"</span>
        <span>"{sayExample("colour maroon kar do", getUiLang())}"</span>
        <span>"{sayExample("spec bhejo", getUiLang())}"</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {specs.length === 0 ? (
          <div className="col-span-2 bg-[#16213e] border border-[#0f3460] p-8 text-center rounded-xl text-gray-400 text-sm">
            {tx("Koi specification card abhi exist nahi karta. Boliye: \"Kurte ka collar round, sleeve full, colour blue\"")}
          </div>
        ) : (
          specs.map((s) => (
            <div key={s.id} className="bg-[#16213e] border border-[#0f3460] rounded-xl p-4 space-y-3 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-[#0f3460]">
                <span className="font-bold text-white text-sm">{s.title || 'Specification'}</span>
                <span
                  className={`px-2 py-0.5 rounded uppercase text-xs font-bold ${
                    s.status === 'agreed'
                      ? 'bg-green-500/20 text-green-400'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {s.status} (rev {s.current_revision})
                </span>
              </div>

              <div className="space-y-1.5 text-gray-300">
                {s.fields &&
                  Object.entries(s.fields).map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <span className="text-gray-400 capitalize">{k}:</span>
                      <span className="font-semibold text-white capitalize">{String(v)}</span>
                    </div>
                  ))}
              </div>

              <div className="pt-2 border-t border-[#0f3460] flex justify-between items-center">
                <span className="text-xs text-gray-500">
                  {s.commitment_id ? `${linkUi(language, 'orderOf')}: ${s.customer_name || '#' + s.commitment_id}` : linkUi(language, 'notLinked')}
                </span>
                {s.commitment_id && (
                <button
                  type="button"
                  onClick={() => onOpenOrder?.(s.commitment_id)}
                  data-voice="vp-open-order"
                  className="px-3 py-1 bg-[#262626] hover:bg-[#333333] text-zinc-200 rounded"
                >
                  {linkUi(language, 'openOrder')} →
                </button>
                )}
                <button
                  data-voice="vp-share"
                  className="px-3 py-1 bg-[#e94560] text-white font-bold rounded"
                >
                  {tx("Spec Bhejo (Share Link)")}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
