import React, { useEffect, useMemo } from 'react';
import { Pin } from 'lucide-react';
import type { MixCollection, PlaylistCoverConfig, Track, ZonedSettings } from '../types';
import { PlayIcon, ZonedLogo, ZonedWordmark } from './Icons';
import {
  PlaylistCoverArt,
  assignUniqueCoverTemplates,
  resolvePlaylistCoverConfig,
} from './PlaylistCoverArt';

interface MusicHomeProps {
  tracks: Track[];
  smartMixes: MixCollection[];
  playlistCoverConfigs?: Record<string, PlaylistCoverConfig>;
  playlistCovers?: Record<string, string>;
  likedCount: number;
  wishlistCount: number;
  jumpBackIn: Track[];
  currentTrackId?: string;
  settings: ZonedSettings;
  userAvatar?: string;
  userInitial: string;
  sleepLabel?: string;
  partyActive: boolean;
  onOpenFocus: () => void;
  onOpenParty: () => void;
  onOpenSettings: () => void;
  onSwitchToVideo: () => void;
  onOpenLiked: () => void;
  onOpenWishlist: () => void;
  onSelectMix: (mix: MixCollection) => void;
  onPlayTrack: (track: Track, contextList: Track[]) => void;
  onEnsureDriveCover?: (track: Track) => void;
  onOpenPinnedPicker?: () => void;
}

export const MusicHome: React.FC<MusicHomeProps> = ({
  tracks,
  smartMixes,
  playlistCoverConfigs = {},
  playlistCovers = {},
  jumpBackIn,
  currentTrackId,
  settings,
  userAvatar,
  userInitial,
  sleepLabel,
  partyActive,
  onOpenFocus,
  onOpenParty,
  onOpenSettings,
  onSelectMix,
  onPlayTrack,
  onEnsureDriveCover,
  onOpenPinnedPicker,
}) => {
  const pinnedTrack = settings.pinnedTrackKey
    ? tracks.find((t) => t.key === settings.pinnedTrackKey)
    : undefined;

  const allocatedSmartTemplates = useMemo(
    () =>
      assignUniqueCoverTemplates(
        smartMixes.map((m) => ({ id: m.id, title: m.title })),
        playlistCoverConfigs
      ),
    [smartMixes, playlistCoverConfigs]
  );

  useEffect(() => {
    if (!onEnsureDriveCover) return;
    if (pinnedTrack?.driveFileId && !pinnedTrack.hasOfficialCover) {
      onEnsureDriveCover(pinnedTrack);
    }
    jumpBackIn.slice(0, 6).forEach((t) => {
      if (t.driveFileId && !t.hasOfficialCover) {
        onEnsureDriveCover(t);
      }
    });
  }, [pinnedTrack, jumpBackIn, onEnsureDriveCover]);

  return (
    <div className="space-y-7 pb-6">
      {/* Matte Top Header (Double-tap Home tab switches Audio <-> Video) */}
      <header
        className={`relative rounded-2xl overflow-hidden border border-white/[0.07] bg-[#111114] ${
          settings.bannerUrl ? 'keep-dark' : ''
        }`}
        style={
          settings.bannerUrl
            ? {
                backgroundImage: `linear-gradient(to bottom, rgba(9,9,11,0.55), rgba(9,9,11,0.92)), url(${settings.bannerUrl})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : undefined
        }
      >
        <div className="px-3 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <ZonedLogo size={34} mode="music" className="shrink-0" />
            <div className="min-w-0">
              <div className="flex items-baseline gap-1 sm:gap-1.5">
                <h1 className={`text-[21px] sm:text-3xl leading-none tracking-tight ${settings.bannerUrl ? 'text-zinc-50' : 'text-white'}`}>
                  <ZonedWordmark />
                </h1>
                <span className="text-[9px] sm:text-[11px] uppercase tracking-[0.12em] sm:tracking-[0.2em] text-[#C2465C] font-semibold shrink-0">
                  Music
                </span>
              </div>
              {sleepLabel && (
                <div className="font-mono-num text-[11px] text-[#C2465C] mt-1">
                  Sleep • {sleepLabel}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenFocus}
              className={`min-h-[34px] sm:min-h-[38px] px-2.5 sm:px-3.5 rounded-full text-[11px] sm:text-xs font-semibold border transition-colors ${
                settings.lightMode && !settings.bannerUrl
                  ? 'bg-[#E8D8DD] hover:bg-[#DEC8CF] border-[#7A182B]/18 text-[#240A10]'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.08] text-zinc-100'
              }`}
            >
              Focus
            </button>
            <button
              type="button"
              onClick={onOpenParty}
              className={`min-h-[34px] sm:min-h-[38px] px-2.5 sm:px-3.5 rounded-full text-[11px] sm:text-xs font-semibold border transition-colors ${
                partyActive
                  ? settings.lightMode
                    ? 'bg-[#A8384F] border-[#BE4B63] text-[#FBF5F7] z-accent-btn'
                    : 'bg-[#7B1E30] border-[#C2465C] text-[#FBF5F7] z-accent-btn'
                  : settings.lightMode && !settings.bannerUrl
                  ? 'bg-[#A8384F]/12 hover:bg-[#A8384F]/20 border-[#A8384F]/30 text-[#A8384F]'
                  : 'bg-[#7B1E30]/20 hover:bg-[#7B1E30]/35 border-[#C2465C]/35 text-[#C2465C]'
              }`}
            >
              Party
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open Settings"
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full overflow-hidden border text-xs sm:text-sm font-semibold flex items-center justify-center transition-colors ${
                settings.lightMode && !settings.bannerUrl
                  ? 'border-[#7A182B]/20 bg-[#EFE3E6] text-[#240A10] hover:border-[#7A182B]/50'
                  : 'border-white/[0.12] bg-[#1A1A1F] text-zinc-100 hover:border-[#C2465C]/60'
              }`}
            >
              {settings.avatarUrl || userAvatar ? (
                <img
                  src={settings.avatarUrl || userAvatar}
                  alt="Profile"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{userInitial}</span>
              )}
            </button>
          </div>
        </div>

        {/* Optional Pinned Home Song */}
        {pinnedTrack && (
          <div className="px-4 sm:px-6 pb-4">
            <div
              className={`w-full flex items-center gap-2.5 p-2.5 rounded-xl border transition-colors ${
                settings.lightMode && !settings.bannerUrl
                  ? 'bg-[#EFE3E6] border-[#7A182B]/18 hover:border-[#7A182B]/40'
                  : 'bg-black/45 border-white/[0.08] hover:border-[#C2465C]/40'
              }`}
            >
              <button
                type="button"
                onClick={() => onPlayTrack(pinnedTrack, tracks)}
                className="flex items-center gap-3 min-w-0 flex-1 text-left"
              >
                <img
                  src={pinnedTrack.cover}
                  alt={pinnedTrack.title}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-lg object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div
                    className={`font-mono-num text-[10px] uppercase tracking-widest font-semibold ${
                      settings.lightMode && !settings.bannerUrl ? 'text-[#A8384F]' : 'text-[#C2465C]'
                    }`}
                  >
                    Pinned Track
                  </div>
                  <div
                    className={`font-zoned-heading text-base truncate ${
                      settings.lightMode && !settings.bannerUrl ? 'text-[#240A10]' : 'text-zinc-100'
                    }`}
                  >
                    {pinnedTrack.title}
                  </div>
                  <div
                    className={`text-xs truncate ${
                      settings.lightMode && !settings.bannerUrl ? 'text-[#66434C]' : 'text-zinc-400'
                    }`}
                  >
                    {pinnedTrack.artist}
                  </div>
                </div>
              </button>
              {onOpenPinnedPicker && (
                <button
                  type="button"
                  onClick={onOpenPinnedPicker}
                  aria-label="Change pinned song"
                  title="Change pinned song"
                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                    settings.lightMode && !settings.bannerUrl
                      ? 'bg-[#E5D4D9] text-[#240A10] hover:bg-[#DAC2CA]'
                      : 'bg-white/[0.08] text-zinc-200 hover:bg-white/[0.16]'
                  }`}
                >
                  <Pin size={13} />
                </button>
              )}
              <button
                type="button"
                onClick={() => onPlayTrack(pinnedTrack, tracks)}
                aria-label={`Play ${pinnedTrack.title}`}
                className={`w-9 h-9 rounded-full text-[#FBF5F7] z-accent-btn flex items-center justify-center shrink-0 transition-colors ${
                  settings.lightMode
                    ? 'bg-[#A8384F] hover:bg-[#B5435A]'
                    : 'bg-[#7B1E30] hover:bg-[#93263B]'
                }`}
              >
                <PlayIcon size={16} />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Your Mixes / Smart Mixes — Layered Editorial Cards (STRAIGHT square covers inside matte vertical backing) */}
      <section aria-label="Your Mixes">
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="font-zoned-heading text-xl sm:text-2xl text-zinc-100">Your Mixes</h2>
          <span className="font-mono-num text-[11px] uppercase tracking-widest text-zinc-500">
            SMART SHELF
          </span>
        </div>

        <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible">
          {smartMixes.map((mix) => {
            const resolvedCover = resolvePlaylistCoverConfig(
              mix.id,
              mix.title,
              playlistCoverConfigs,
              playlistCovers,
              allocatedSmartTemplates[mix.id]
            );
            return (
              <button
                key={mix.id}
                type="button"
                onClick={() => onSelectMix({ ...mix, coverConfig: resolvedCover })}
                className="shrink-0 w-44 sm:w-auto text-left rounded-2xl p-3 bg-[#111114] hover:bg-[#16161B] border border-white/[0.07] hover:border-[#C2465C]/40 transition-colors flex flex-col"
              >
                {/* Borderless matte editorial SVG cover (or uploaded photo) */}
                <div className="w-full aspect-square rounded-xl overflow-hidden">
                  <PlaylistCoverArt
                    title={mix.title}
                    templateId={resolvedCover.templateId}
                    theme={resolvedCover.theme}
                    lightMode={settings.lightMode}
                    customImage={resolvedCover.customImage}
                  />
                </div>
                <div className="mt-3 px-0.5">
                  <div className="font-zoned-heading text-base text-zinc-100 truncate">
                    {mix.title}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-0.5 font-mono-num">
                    {mix.tracks.length} tracks
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Jump Back In — Slim Horizontal Matte Editorial Track Rows */}
      <section aria-label="Jump Back In">
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="font-zoned-heading text-xl sm:text-2xl text-zinc-100">Jump Back In</h2>
          <span className="font-mono-num text-[11px] uppercase tracking-widest text-zinc-500">
            QUICK RESUME
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {jumpBackIn.slice(0, 6).map((track) => {
            const active = track.id === currentTrackId;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => onPlayTrack(track, jumpBackIn)}
                className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors ${
                  active
                    ? 'bg-[#7B1E30]/20 border-[#C2465C]/45'
                    : 'bg-[#111114] hover:bg-[#16161B] border-white/[0.07]'
                }`}
              >
                <img
                  src={track.cover}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-lg object-cover border border-white/[0.07] shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div
                    className={`font-zoned-heading text-base truncate ${
                      active ? 'text-[#E37C8F]' : 'text-zinc-100'
                    }`}
                  >
                    {track.title}
                  </div>
                  <div className="text-xs text-zinc-400 truncate">
                    {track.artist} • {track.folder}
                  </div>
                </div>
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                    settings.lightMode
                      ? 'bg-[#E8D8DD] text-[#240A10]'
                      : 'bg-white/[0.06] text-zinc-200'
                  }`}
                >
                  <PlayIcon size={15} />
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
