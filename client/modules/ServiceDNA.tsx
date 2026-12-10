import React, { useEffect, useState } from 'react';
import { linkUi } from '@zubaan/shared';
import { sayExample, getUiLang } from '@zubaan/shared';
import { useDataChanged } from '../voice/dataChanged.js';
import { tx } from '@zubaan/shared';

export const ServiceDNA: React.FC<{ language?: string; onOpenOrder?: (id: number) => void }> = ({ language, onOpenOrder }) => {
  const [entries, setEntries] = useState<any[]>([]);
  const [customerQuery, setCustomerQuery] = useState('');

  const fetchEntries = () => {
    fetch('/api/service-entries')
      .then((r) => r.json())
      .then(setEntries)
      .catch(() => {});
  };

  useEffect(() => {
    fetchEntries();
  }, []);
  useDataChanged(fetchEntries);

  const filtered = customerQuery
    ? entries.filter(
        (e) =>
          e.customer_name?.toLowerCase().includes(customerQuery.toLowerCase()) ||
          e.label?.toLowerCase().includes(customerQuery.toLowerCase())
      )
    : entries;

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="bg-[#16213e] border border-[#0f3460] p-4 rounded-xl flex justify-between items-center">
        <div>
          <h2 className="text-lg font-bold text-white">{tx("ServiceDNA (Past Repairs & Maintenance History)")}</h2>
          <p className="text-xs text-gray-400 mt-1">
            {tx("Grahak ya gaadi ke aadhar par pichhla kaam aur part badalne ka timestamped record.")}
          </p>
        </div>
      </div>

      <div className="bg-[#16213e] border border-[#0f3460] p-3 rounded-xl flex items-center justify-between text-xs text-gray-300">
        <span className="font-semibold text-[#e94560]">{tx("Bolo (Voice commands):")}</span>
        <span>"{sayExample("Rahul ki bike ki history", getUiLang())}"</span>
        <span>"{sayExample("last kab aayi thi", getUiLang())}"</span>
        <span>"{sayExample("service record jodo: chain badli, 1800", getUiLang())}"</span>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={customerQuery}
          onChange={(e) => setCustomerQuery(e.target.value)}
          data-voice="sd-search"
          placeholder={tx("Filter by customer name or vehicle (e.g., Rahul, Splendor)...")}
          className="flex-1 bg-[#16213e] border border-[#0f3460] px-3 py-2 rounded-lg text-xs text-white outline-none focus:border-[#e94560]"
        />
        {customerQuery && (
          <button
            onClick={() => setCustomerQuery('')}
            data-voice="sd-clear"
            className="px-3 py-2 bg-[#0f3460] text-gray-200 text-xs rounded-lg"
          >
            {tx("Clear")}
          </button>
        )}
      </div>

      <div className="bg-[#16213e] border border-[#0f3460] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#0f3460] flex justify-between items-center">
          <h3 className="text-sm font-bold text-white">{tx("Service History Records")}</h3>
          <span className="text-xs text-gray-400">{filtered.length} entries</span>
        </div>

        <div className="divide-y divide-[#0f3460]">
          {filtered.map((e) => (
            <div key={e.id} className="p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-2 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-white text-sm">{e.customer_name || 'Customer'}</span>
                  <span className="px-2 py-0.5 rounded bg-[#0f3460] text-gray-300 text-xs">
                    {e.label || 'Asset / Vehicle'}
                  </span>
                </div>
                <p className="text-gray-300 font-medium">{tx("Work Done:")}{' '}{e.work_done}</p>
                {e.parts && <p className="text-gray-400">{tx("Parts Used:")}{' '}{e.parts}</p>}
                {e.notes && <p className="text-gray-500 italic">{tx("Notes:")}{' '}{e.notes}</p>}
              </div>

              <div className="text-right space-y-1">
                {e.cost != null && (
                  <span className="font-bold text-white text-sm block">{tx("Cost: ₹")}{e.cost}</span>
                )}
                <span className="text-gray-400 block text-xs">{tx("Date:")}{' '}{e.date}</span>
                {e.commitment_id && (
                <button
                  type="button"
                  onClick={() => onOpenOrder?.(e.commitment_id)}
                  data-voice="sd-open-order"
                  className="px-3 py-1 bg-[#262626] hover:bg-[#333333] text-zinc-200 rounded"
                >
                  {linkUi(language, 'openOrder')} →
                </button>
                )}
                {e.next_service_due && (
                  <span className="text-amber-400 block text-xs">
                    {tx("Next Service:")}{' '}{e.next_service_due}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
