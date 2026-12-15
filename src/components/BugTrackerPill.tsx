import React, { useState } from 'react';
import { Bug, X, ChevronUp, ChevronDown } from 'lucide-react';
import type { BugLogEntry } from '../types';

interface BugTrackerPillProps {
  logs: BugLogEntry[];
  visible: boolean;
  onDismiss: () => void;
  onReportBug: () => void;
}

export const BugTrackerPill: React.FC<BugTrackerPillProps> = ({
  logs,
  visible,
  onDismiss,
  onReportBug,
}) => {
  const [expanded, setExpanded] = useState(false);
  if (!visible) return null;

  return (
    <div className="fixed bottom-24 right-4 z-40 max-w-xs w-full sm:w-72">
      {expanded && (
        <div className="mb-2 p-3 rounded-2xl bg-[#111116]/95 border border-[rgba(255,255,255,0.1)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
              Session Logs ({logs.length})
            </span>
            <button
              type="button"
              onClick={onReportBug}
              className="text-[11px] text-[#C2465C] hover:underline"
            >
              Attach to Bug Report
            </button>
          </div>
          <div className="max-h-36 overflow-y-auto space-y-1 font-mono text-[10px] text-zinc-400">
            {logs.length > 0 ? (
              logs.slice(-10).map((entry) => (
                <div key={entry.id} className="truncate">
                  [{entry.time}] {entry.message}
                </div>
              ))
            ) : (
              <div>No runtime issues captured.</div>
            )}
          </div>
        </div>
      )}

      <div className="ml-auto w-fit flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#15151B]/95 border border-[rgba(255,255,255,0.1)] text-xs text-zinc-200">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5"
        >
          <Bug className="w-3.5 h-3.5 text-[#C2465C]" />
          <span>Logs ({logs.length})</span>
          {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss bug log pill"
          className="p-0.5 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};
