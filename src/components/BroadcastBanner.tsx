import React from 'react';
import { Megaphone, X } from 'lucide-react';
import type { AppMode } from '../types';

interface BroadcastBannerProps {
  text: string;
  mode: AppMode;
  onDismiss: () => void;
}

export const BroadcastBanner: React.FC<BroadcastBannerProps> = ({ text, mode, onDismiss }) => {
  if (!text) return null;
  const accent = mode === 'video' ? 'border-[#B86B89]/35 bg-[#6E354B]/20' : 'border-[#C2465C]/35 bg-[#7B1E30]/20';

  return (
    <div
      className={`mb-3 px-3.5 py-2 rounded-2xl border ${accent} flex items-center justify-between gap-3 text-xs text-zinc-100`}
      role="status"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Megaphone className="w-3.5 h-3.5 shrink-0 text-white/80" />
        <p className="truncate">{text}</p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss update banner"
        className="p-1 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
