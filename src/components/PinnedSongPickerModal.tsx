import React, { useEffect, useMemo, useState } from 'react';
import { Check, Pin, Search, X } from 'lucide-react';
import type { Track } from '../types';

export interface PinnedSongPickerModalProps {
  open: boolean;
  tracks: Track[];
  pinnedTrackKey: string;
  lightMode?: boolean;
  onSelect: (trackKey: string) => void;
  onClose: () => void;
}

export const PinnedSongPickerModal: React.FC<PinnedSongPickerModalProps> = ({
  open,
  tracks,
  pinnedTrackKey,
  lightMode = false,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const currentPinned = useMemo(
    () => (pinnedTrackKey ? tracks.find((t) => t.key === pinnedTrackKey) || null : null),
    [tracks, pinnedTrackKey]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        (t.album && t.album.toLowerCase().includes(q)) ||
        (t.folder && t.folder.toLowerCase().includes(q))
    );
  }, [tracks, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[88] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm sm:p-4"
      onClick={onClose}
      data-testid="pinned-song-picker-modal"
    >
      <div
        className={`w-full sm:max-w-lg max-h-[82vh] flex flex-col rounded-t-3xl sm:rounded-3xl border shadow-2xl overflow-hidden ${
          lightMode
            ? 'bg-[#F7EFF1] border-[#7A182B]/20 text-[#240A10]'
            : 'bg-[#190C11] border-[#B66773]/20 text-zinc-100'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag Handle (mobile) */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div
            className={`w-10 h-1 rounded-full ${
              lightMode ? 'bg-[#7A182B]/25' : 'bg-white/20'
            }`}
          />
        </div>

        {/* Header */}
        <div
          className={`flex items-center justify-between px-5 py-3.5 border-b ${
            lightMode ? 'border-[#7A182B]/14' : 'border-white/[0.08]'
          }`}
        >
          <div className="flex items-center gap-2">
            <Pin className={`w-4 h-4 ${lightMode ? 'text-[#7A182B]' : 'text-[#C85C72]'}`} />
            <div>
              <h3 className="zoned-heading text-xl font-semibold leading-tight">
                Pin Signature Track
              </h3>
              <p className={`text-[11px] ${lightMode ? 'text-[#66434C]' : 'text-zinc-400'}`}>
                Shown on Home &amp; powers Pinned Song BG
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pinned track picker"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
              lightMode
                ? 'bg-[#E8D8DD] text-[#240A10] hover:bg-[#DFC9D0]'
                : 'bg-white/10 text-zinc-200 hover:bg-white/15'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Input + Clear Pin Row */}
        <div className="px-5 pt-3.5 pb-2.5 space-y-2.5">
          <div
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl border ${
              lightMode
                ? 'bg-[#EFE3E6] border-[#7A182B]/18'
                : 'bg-black/30 border-white/[0.09]'
            }`}
          >
            <Search
              className={`w-4 h-4 shrink-0 ${lightMode ? 'text-[#66434C]' : 'text-zinc-400'}`}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by song title, artist, or folder…"
              autoFocus
              className={`w-full bg-transparent text-sm focus:outline-none ${
                lightMode
                  ? 'text-[#240A10] placeholder:text-[#66434C]/70'
                  : 'text-white placeholder:text-zinc-500'
              }`}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className={`p-1 rounded-full ${
                  lightMode
                    ? 'text-[#66434C] hover:bg-[#DFC9D0]'
                    : 'text-zinc-400 hover:bg-white/10'
                }`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {currentPinned && (
            <div
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                lightMode
                  ? 'bg-[#EFE3E6] border-[#7A182B]/18'
                  : 'bg-[#7B1E30]/15 border-[#C85C72]/25'
              }`}
            >
              <span className="truncate">
                <strong className={lightMode ? 'text-[#7A182B]' : 'text-[#E48A9D]'}>
                  Pinned:
                </strong>{' '}
                {currentPinned.title} — {currentPinned.artist}
              </span>
              <button
                type="button"
                onClick={() => {
                  onSelect('');
                  onClose();
                }}
                className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  lightMode
                    ? 'bg-[#E8D8DD] text-[#240A10] hover:bg-[#DFC9D0]'
                    : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                }`}
              >
                Remove
              </button>
            </div>
          )}
        </div>

        {/* Scrollable Track List */}
        <div className="flex-1 overflow-y-auto px-4 pb-5 space-y-1">
          {filtered.length === 0 ? (
            <div
              className={`py-10 text-center text-xs ${
                lightMode ? 'text-[#66434C]' : 'text-zinc-400'
              }`}
            >
              No tracks match &ldquo;{query}&rdquo;
            </div>
          ) : (
            filtered.map((t) => {
              const isSelected = t.key === pinnedTrackKey;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onSelect(t.key);
                    onClose();
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition-colors ${
                    isSelected
                      ? lightMode
                        ? 'bg-[#7A182B] text-[#FBF5F7] z-accent-btn'
                        : 'bg-[#7B1E30] text-white z-accent-btn'
                      : lightMode
                      ? 'hover:bg-[#EFE3E6] text-[#240A10]'
                      : 'hover:bg-white/[0.06] text-zinc-100'
                  }`}
                >
                  <img
                    src={t.cover}
                    alt={t.title}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-xl object-cover shrink-0 bg-black/20"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{t.title}</p>
                    <p
                      className={`text-xs truncate ${
                        isSelected
                          ? 'text-[#FBF5F7]/80'
                          : lightMode
                          ? 'text-[#66434C]'
                          : 'text-zinc-400'
                      }`}
                    >
                      {t.artist}
                      {t.folder ? ` · ${t.folder}` : ''}
                    </p>
                  </div>
                  {isSelected && <Check className="w-4 h-4 shrink-0" />}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
