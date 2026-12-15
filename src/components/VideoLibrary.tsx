import React, { useMemo, useRef, useState } from 'react';
import { Folder, Bookmark, Play, Upload, Trash2, Video, Lock, Unlock } from 'lucide-react';
import type { VideoItem, VideoReaction } from '../types';

interface VideoLibraryProps {
  localVideos: VideoItem[];
  watchlist: VideoItem[];
  vaultLocked?: boolean;
  reactions?: Record<string, VideoReaction>;
  onPlayVideo: (video: VideoItem) => void;
  onSelectVideo: (video: VideoItem) => void;
  onRemoveWatchlist: (video: VideoItem) => void;
  onPickLocalVideos: (files: FileList) => void;
}

type LibraryView = 'personal' | 'watchlist';

export const VideoLibrary: React.FC<VideoLibraryProps> = ({
  localVideos,
  watchlist,
  vaultLocked = false,
  reactions = {},
  onPlayVideo,
  onSelectVideo,
  onRemoveWatchlist,
  onPickLocalVideos,
}) => {
  const [view, setView] = useState<LibraryView>('personal');
  const [vaultUnlockedSession, setVaultUnlockedSession] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isVaultGuarded = vaultLocked && !vaultUnlockedSession;

  // Strictly personal / non-movie, non-series videos (camera clips, screen recordings, personal imports)
  const personalVideos = useMemo(
    () => localVideos.filter((v) => Boolean(v.isPersonal)),
    [localVideos]
  );

  const folders = useMemo(() => {
    const map = new Map<string, VideoItem[]>();
    for (const v of personalVideos) {
      const f = v.folder || 'Personal Videos';
      const arr = map.get(f) || [];
      arr.push(v);
      map.set(f, arr);
    }
    return Array.from(map.entries());
  }, [personalVideos]);

  return (
    <div className="space-y-5 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div>
          <h1 className="zoned-heading text-2xl sm:text-3xl text-white">Video Library</h1>
          <p className="text-xs text-zinc-400">
            Personal clips, camera recordings &amp; screen captures • {personalVideos.length}{' '}
            {personalVideos.length === 1 ? 'clip' : 'clips'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#6E354B] hover:bg-[#7F3E57] text-xs font-medium text-white z-accent-btn"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Add Personal Video</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              onPickLocalVideos(e.target.files);
              e.target.value = '';
            }
          }}
        />
      </header>

      {/* Personal Vault / Watchlist Toggle */}
      <div
        className="inline-flex p-1 rounded-2xl bg-[#131317] border border-[rgba(255,255,255,0.08)]"
        role="tablist"
        aria-label="Video library sections"
      >
        <button
          type="button"
          role="tab"
          aria-selected={view === 'personal'}
          onClick={() => setView('personal')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
            view === 'personal' ? 'bg-[#6E354B] text-white z-accent-btn' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Video className="w-3.5 h-3.5" />
          <span>Personal Videos ({personalVideos.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'watchlist'}
          onClick={() => setView('watchlist')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors ${
            view === 'watchlist' ? 'bg-[#6E354B] text-white z-accent-btn' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          <span>Watchlist ({watchlist.length})</span>
        </button>
      </div>

      {/* Personal Videos View (Never duplicates movies/series from Video Home) */}
      {view === 'personal' && (
        <div className="space-y-4" data-stagger-tile>
          {isVaultGuarded ? (
            <div className="p-8 rounded-3xl bg-[#121216] border border-[#B86B89]/30 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#6E354B]/25 border border-[#B86B89]/40 flex items-center justify-center text-[#B86B89]">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="zoned-heading text-xl text-white">Personal Vault Locked</h2>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  Personal Vault Lock is active in Video Settings. Confirm below to view your private
                  clips for this session.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVaultUnlockedSession(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#6E354B] hover:bg-[#7F3E57] text-xs font-semibold text-white z-accent-btn"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Unlock Personal Vault</span>
              </button>
            </div>
          ) : personalVideos.length === 0 ? (
            <div className="p-8 rounded-3xl bg-[#121216] border border-[rgba(255,255,255,0.07)] text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#6E354B]/20 border border-[#B86B89]/30 flex items-center justify-center text-[#B86B89]">
                <Video className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="zoned-heading text-xl text-white">Your Personal Video Vault</h2>
                <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
                  Keep camera recordings, screen captures, and personal clips neatly separated from movies and series on Video Home.
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#6E354B] hover:bg-[#7F3E57] text-xs font-medium text-white z-accent-btn"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Add Personal Video</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {folders.map(([folderName, items]) => (
                <div
                  key={folderName}
                  className="rounded-2xl bg-[#121216] border border-[rgba(255,255,255,0.07)] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Folder className="w-4 h-4 text-[#B86B89]" />
                      <h3 className="text-sm font-semibold text-white">{folderName}</h3>
                    </div>
                    <span className="text-xs text-zinc-500">
                      {items.length} {items.length === 1 ? 'video' : 'videos'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {items.map((video) => (
                      <div
                        key={video.id}
                        className="rounded-2xl bg-[#17171D] border border-[rgba(255,255,255,0.06)] p-3 flex items-center gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => onPlayVideo(video)}
                          aria-label={`Play ${video.title}`}
                          className="w-14 h-14 rounded-xl overflow-hidden bg-[#1F1F27] border border-[rgba(255,255,255,0.07)] relative shrink-0"
                        >
                          <img
                            src={video.poster}
                            alt={video.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/35 flex items-center justify-center text-white">
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </span>
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-white truncate">{video.title}</p>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            {video.sizeMb ? `${video.sizeMb} MB` : 'Local Clip'} • {video.year}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Watchlist View */}
      {view === 'watchlist' && (
        <div className="space-y-3" data-stagger-tile>
          {watchlist.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {watchlist.map((v) => (
                <div
                  key={v.id}
                  className="flex items-center gap-3 p-3 rounded-2xl bg-[#121216] border border-[rgba(255,255,255,0.07)]"
                >
                  <img
                    src={v.poster}
                    alt={v.title}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-xl object-cover shrink-0"
                  />
                  <button
                    type="button"
                    onClick={() => onSelectVideo(v)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-sm font-semibold text-white truncate">{v.title}</p>
                    <p className="text-xs text-zinc-400 truncate">
                      {v.year} • IMDb {v.imdbRating || v.rating} • {v.ottIndia?.[0] || v.kind}
                    </p>
                    {reactions[v.id] && (
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-[#6E354B]/25 text-[10px] uppercase tracking-wider text-[#E6C3D0]">
                        {reactions[v.id]}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveWatchlist(v)}
                    aria-label={`Remove ${v.title} from watchlist`}
                    className="p-2 rounded-xl bg-[#1A1A20] text-zinc-400 hover:text-white shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 rounded-2xl bg-[#121216] border border-[rgba(255,255,255,0.07)] text-center text-sm text-zinc-400">
              Your watchlist is empty. Swipe right in Flip or bookmark titles in Video Discover.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
