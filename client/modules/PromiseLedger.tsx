import React, { useEffect, useState, useCallback } from 'react';
import { Icon } from '../ui/Icon';
import { tx } from '@zubaan/shared';
import { sayExample, getUiLang } from '@zubaan/shared';

interface PromiseLedgerProps {
  onSelectCommitment?: (id: number) => void;
  refreshTrigger?: number;
}

export const PromiseLedger: React.FC<PromiseLedgerProps> = ({
  onSelectCommitment,
  refreshTrigger,
}) => {
  const [commitments, setCommitments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchCommitments = useCallback(() => {
    fetch('/api/commitments')
      .then((r) => r.json())
      .then((data) => {
        setCommitments(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to fetch commitments:', err);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    fetchCommitments();

    // Listen to Server-Sent Events stream for instant updates
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/stream');
      es.addEventListener('data.changed', () => {
        fetchCommitments();
      });
    } catch { }

    // Listen to local DOM events dispatched after immediate proposal execution
    const handleLocalDataChange = () => fetchCommitments();
    window.addEventListener('data.changed', handleLocalDataChange);

    return () => {
      es?.close();
      window.removeEventListener('data.changed', handleLocalDataChange);
    };
  }, [fetchCommitments]);

  // Also refetch when refreshTrigger prop updates
  useEffect(() => {
    if (refreshTrigger) {
      fetchCommitments();
    }
  }, [refreshTrigger, fetchCommitments]);

  const statusChip = (status?: string | null) => {
    switch (status) {
      case 'acknowledged':
        return {
          label: 'Dono ne maana',
          icon: '✓',
          className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        };
      case 'shared':
        return {
          label: 'Bheja gaya, jawab nahi',
          icon: '⏳',
          className: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
        };
      case 'disputed':
        return {
          label: 'Vivaad: do versions',
          icon: '⚠️',
          className: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
        };
      case 'private_note':
      default:
        return {
          label: 'Sirf aapka note',
          icon: '📝',
          className: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        };
    }
  };

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const ul = getUiLang();
      return d.toLocaleDateString(ul === 'en' ? 'en-IN' : `${ul}-IN`, { day: 'numeric', month: 'short' });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12" data-voice="promise-ledger-screen">
      {/* Voice command hints bar */}
      <div className="bg-[#141414] border border-[#262626] p-4 rounded-xl flex flex-wrap items-center justify-between text-xs text-gray-400 gap-2 shadow">
        <span className="font-semibold text-white">{tx("Bolo (Voice commands):")}</span>
        <span className="bg-[#1c1c1c] px-2 py-1 rounded text-gray-300">"{sayExample("Amit ji ka order kholo", getUiLang())}"</span>
        <span className="bg-[#1c1c1c] px-2 py-1 rounded text-gray-300">"{sayExample("pehla order kholo", getUiLang())}"</span>
        <span className="bg-[#1c1c1c] px-2 py-1 rounded text-gray-300">"{sayExample("Sharma ji 2000 ka, 1000 advance", getUiLang())}"</span>
      </div>

      <div className="bg-[#141414] border border-[#262626] rounded-xl overflow-hidden shadow-xl">
        <div className="p-5 border-b border-[#262626] flex justify-between items-center">
          <div>
            <h2 className="text-xl font-light text-white tracking-tight">Promise Ledger</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              {tx("Order, advance, balance aur grahak ki zubaan ka auditable hisaab.")}
            </p>
          </div>
          <span className="text-xs font-mono text-gray-400 bg-[#1c1c1c] px-2.5 py-1 rounded border border-[#2c2c2c]">
            {commitments.length} {commitments.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs font-mono text-gray-500">
            {tx("Records load ho rahe hain...")}
          </div>
        ) : commitments.length === 0 ? (
          <div className="p-12 text-center text-sm text-gray-400 font-mono">
            {tx("Abhi tak koi order record nahi hai. Boliye: \"Naya order banao\".")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm text-gray-300 border-collapse">
              <thead className="bg-[#0f0f0f] text-xs font-mono text-gray-400 uppercase tracking-wider border-b border-[#262626]">
                <tr>
                  <th className="p-3.5 pl-5">{tx("Customer")}</th>
                  <th className="p-3.5">{tx("Item")}</th>
                  <th className="p-3.5">{tx("Total")}</th>
                  <th className="p-3.5">{tx("Advance")}</th>
                  <th className="p-3.5">{tx("Baaqi")}</th>
                  <th className="p-3.5">{tx("Due Date")}</th>
                  <th className="p-3.5">{tx("Status")}</th>
                  <th className="p-3.5 pr-5 text-right">{tx("Actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222222]">
                {commitments.map((c, index) => {
                  const chip = statusChip(c.status);
                  return (
                    <tr
                      key={c.id || index}
                      onClick={() => onSelectCommitment && onSelectCommitment(c.id)}
                      className="hover:bg-[#1c1c1c] transition-colors cursor-pointer group"
                      data-voice="pl-row"
                    >
                      <td className="p-3.5 pl-5 font-medium text-white group-hover:text-amber-300 transition">
                        {c.customer_name || 'Grahak'}
                      </td>
                      <td className="p-3.5 text-gray-400 text-xs">
                        {c.item || 'Order'}
                      </td>
                      <td className="p-3.5 font-light text-white">
                        ₹{(c.total_amount ?? 0).toLocaleString('en-IN')}
                      </td>
                      <td className="p-3.5 text-emerald-400 font-mono text-xs">
                        ₹{(c.advance_paid ?? 0).toLocaleString('en-IN')}
                      </td>
                      <td className="p-3.5 text-amber-400 font-medium font-mono text-xs">
                        ₹{(c.balance ?? 0).toLocaleString('en-IN')}
                      </td>
                      <td className="p-3.5 text-gray-400 font-mono text-xs">
                        {formatDate(c.payment_due_date || c.delivery_date)}
                      </td>
                      <td className="p-3.5">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${chip.className}`}>
                          <Icon name={chip.icon} size={14} />
                          <span>{tx(chip.label)}</span>
                        </span>
                      </td>
                      <td className="p-3.5 pr-5 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (onSelectCommitment) onSelectCommitment(c.id);
                          }}
                          data-voice="pl-open-row"
                          className="text-xs px-3 py-1 rounded bg-[#242424] text-gray-200 hover:text-white hover:bg-[#333333] transition border border-[#333333]"
                        >
                          {tx("History & Verify")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
