import React, { useRef, useState } from 'react';
import { EyeOff, Eye, KeyRound, RefreshCw, Upload, Play, X } from 'lucide-react';
import type { VideoItem } from '../types';
import { ZonedLogo, ZonedWordmark } from './Icons';

interface VideoHomeProps {
  localVideos: VideoItem[];
  resumeMap: Record<string, number>;
  privateMode: boolean;
  avatarUrl: string;
  userPhotoUrl?: string | null;
  tmdbKey: string;
  omdbKey: string;
  onTogglePrivate: () => void;
  onSaveApiKeys: (tmdbKey: string, omdbKey: string) => void;
  onSwitchToMusic: () => void;
  onOpenSettings: () => void;
  onPlayVideo: (video: VideoItem) => void;
  onSelectVideo: (video: VideoItem) => void;
  onRescanVideos: () => void;
  onPickLocalVideos: (files: FileList) => void;
}

function formatDuration(sec?: number): string {
  if (!sec || sec <= 0) return 'Local';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const VideoHome: React.FC<VideoHomeProps> = ({
  localVideos,
  resumeMap,
  privateMode,
  avatarUrl,
  userPhotoUrl,
  tmdbKey,
  omdbKey,
  onTogglePrivate,
  onSaveApiKeys,
  onOpenSettings,
  onPlayVideo,
  onSelectVideo,
  onRescanVideos,
  onPickLocalVideos,
}) => {
  const [keysModalOpen, setKeysModalOpen] = useState(false);
  const [draftTmdb, setDraftTmdb] = useState(tmdbKey);
  const [draftOmdb, setDraftOmdb] = useState(omdbKey);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cinemaVideos = localVideos.filter((v) => !v.isPersonal);
  const continueWatching = cinemaVideos.filter((v) => {
    const pos = resumeMap[v.id] ?? v.resumeSec ?? 0;
    return pos > 0;
  });

  const avatar = avatarUrl || userPhotoUrl || '';

  return (
    <div className="space-y-6 pb-8">
      {/* Header (Double-tap Home tab switches Video <-> Audio) */}
      <header className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2.5">
          <ZonedLogo size={36} mode="video" className="shrink-0" />
          <div className="flex items-baseline gap-1.5">
            <h1 className="text-2xl sm:text-3xl leading-none text-white tracking-tight">
              <ZonedWordmark />
            </h1>
            <span className="text-[11px] uppercase tracking-[0.2em] text-[#B86B89] font-semibold">
              Video
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePrivate}
            aria-pressed={privateMode}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              privateMode
                ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                : 'bg-[#141418] border-[rgba(255,255,255,0.08)] text-zinc-300 hover:text-white'
            }`}
          >
            {privateMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>Private</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDraftTmdb(tmdbKey);
              setDraftOmdb(omdbKey);
              setKeysModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-[#141418] border border-[rgba(255,255,255,0.08)] text-zinc-300 hover:text-white"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#B86B89]" />
            <span className="hidden sm:inline">TMDB / OMDb</span>
            <span className="sm:hidden">Keys</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            className="w-9 h-9 rounded-full overflow-hidden border border-[rgba(255,255,255,0.12)] bg-[#18181D] flex items-center justify-center text-xs font-semibold text-zinc-200 shrink-0"
          >
            {avatar ? (
              <img src={avatar} alt="Profile" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              'Z'
            )}
          </button>
        </div>
      </header>

      {/* Continue Watching */}
      <section className="space-y-3" data-stagger-tile>
        <div className="flex items-center justify-between">
          <h2 className="zoned-heading text-xl text-white">Continue Watching</h2>
          <span className="text-xs text-zinc-500">
            {privateMode ? 'Paused in Private Mode' : `${continueWatching.length} active`}
          </span>
        </div>

        {privateMode ? (
          <div className="p-5 rounded-2xl bg-[#121216] border border-[rgba(255,255,255,0.07)] flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#6E354B]/25 border border-[#B86B89]/30 flex items-center justify-center text-[#B86B89]">
                <EyeOff className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-medium text-white">Private Viewing Active</p>
                <p className="text-xs text-zinc-400">
                  Resume history and watch timestamps are hidden and will not be recorded.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onTogglePrivate}
              className="px-3 py-1.5 rounded-xl bg-[#1A1A20] border border-[rgba(255,255,255,0.08)] text-xs text-zinc-200 hover:text-white shrink-0"
            >
              Disable
            </button>
          </div>
        ) : continueWatching.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {continueWatching.map((video) => {
              const resumeSec = resumeMap[video.id] ?? video.resumeSec ?? 0;
              const pct = video.duration ? Math.min(98, Math.round((resumeSec / video.duration) * 100)) : 28;
              return (
                <div
                  key={video.id}
                  className="p-3.5 rounded-2xl bg-[#131317] border border-[rgba(255,255,255,0.07)] flex items-center gap-3.5 hover:border-[#B86B89]/35 transition-colors"
                >
                  {/* Straight square poster */}
                  <div className="w-20 h-20 rounded-xl bg-[#1A1A20] border border-[rgba(255,255,255,0.07)] p-1 shrink-0">
                    <img
                      src={video.poster}
                      alt={video.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover rounded-lg"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] uppercase tracking-wider text-[#B86B89]">
                      Resume • {formatDuration(resumeSec)}
                    </p>
                    <h3 className="text-sm font-semibold text-white truncate mt-0.5">{video.title}</h3>
                    <p className="text-xs text-zinc-400 truncate mt-0.5">
                      {video.folder || 'Local'} • {formatDuration(video.duration)}
                    </p>
                    <div className="mt-2.5 h-1 w-full rounded-full bg-white/10 overflow-hidden">
                      <div className="h-full bg-[#B86B89] rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onPlayVideo(video)}
                    aria-label={`Resume ${video.title}`}
                    className="w-10 h-10 rounded-full bg-[#6E354B] hover:bg-[#82415A] text-white flex items-center justify-center shrink-0"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-5 rounded-2xl bg-[#121216] border border-[rgba(255,255,255,0.07)] text-xs text-zinc-400">
            Start watching any local or Drive video and your resume position will appear here.
          </div>
        )}
      </section>

      {/* Recent Local Videos */}
      <section className="space-y-3" data-stagger-tile>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="zoned-heading text-xl text-white">Recent Local Videos</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRescanVideos}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#15151A] border border-[rgba(255,255,255,0.08)] text-xs text-zinc-300 hover:text-white"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Rescan</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#6E354B] hover:bg-[#7E3F57] text-xs font-medium text-white"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Add Local Video</span>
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
          </div>
        </div>

        {/* Non-Spotify editorial cards: straight square cover inside matte dark vertical backing card */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
          {cinemaVideos.map((video) => (
            <div
              key={video.id}
              className="group rounded-2xl bg-[#121216] border border-[rgba(255,255,255,0.07)] p-3 flex flex-col justify-between hover:border-[#B86B89]/40 transition-colors"
            >
              <div>
                <button
                  type="button"
                  onClick={() => onPlayVideo(video)}
                  aria-label={`Play ${video.title}`}
                  className="block w-full aspect-square rounded-xl overflow-hidden bg-[#1A1A20] border border-[rgba(255,255,255,0.06)] relative"
                >
                  <img
                    src={video.poster}
                    alt={video.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-[#6E354B]/95 text-white flex items-center justify-center">
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </span>
                </button>
                <h3 className="text-sm font-semibold text-white truncate mt-2.5">{video.title}</h3>
                <p className="text-xs text-zinc-400 truncate mt-0.5">
                  {video.year} • {video.folder || 'Local'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectVideo(video)}
                className="mt-2.5 w-full py-1.5 rounded-lg bg-[#1A1A20] border border-[rgba(255,255,255,0.06)] text-[11px] text-zinc-300 hover:text-white"
              >
                Details & OST
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* TMDB / OMDb Optional Keys Modal */}
      {keysModalOpen && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="TMDB and OMDb API Configuration"
        >
          <div className="w-full max-w-md rounded-3xl bg-[#101014] border border-[rgba(255,255,255,0.09)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="zoned-heading text-xl text-white">TMDB & OMDb Keys</h3>
              <button
                type="button"
                onClick={() => setKeysModalOpen(false)}
                aria-label="Close key settings"
                className="w-8 h-8 rounded-full bg-[#1A1A20] flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Optional personal keys for richer movie posters and IMDb ratings. Without keys, Zoned uses the legal zero-key TVMaze fallback and curated India OTT catalog automatically.
            </p>
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs text-zinc-300">TMDB API Key (optional)</span>
                <input
                  type="password"
                  value={draftTmdb}
                  onChange={(e) => setDraftTmdb(e.target.value)}
                  placeholder="Enter TMDB v3 key..."
                  className="w-full px-3 py-2 rounded-xl bg-[#17171C] border border-[rgba(255,255,255,0.08)] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#B86B89]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-zinc-300">OMDb API Key (optional)</span>
                <input
                  type="password"
                  value={draftOmdb}
                  onChange={(e) => setDraftOmdb(e.target.value)}
                  placeholder="Enter OMDb key..."
                  className="w-full px-3 py-2 rounded-xl bg-[#17171C] border border-[rgba(255,255,255,0.08)] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#B86B89]"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setKeysModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#18181E] text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveApiKeys(draftTmdb.trim(), draftOmdb.trim());
                  setKeysModalOpen(false);
                }}
                className="px-4 py-2 rounded-xl bg-[#6E354B] hover:bg-[#82415A] text-xs font-medium text-white"
              >
                Save Keys
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
