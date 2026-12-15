import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronLeft,
  Copy,
  Edit3,
  Globe,
  GripVertical,
  Image as ImageIcon,
  ListMusic,
  Lock,
  MoreVertical,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  User,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import type {
  MixCollection,
  PlaylistCoverConfig,
  PlaylistCoverTemplateId,
  PlaylistCoverTheme,
  PlaylistVisibility,
  PublicPlaylistShare,
  Track,
} from '../types';
import { HeartIcon, PlayIcon, ShuffleIcon } from './Icons';
import {
  PLAYLIST_COVER_TEMPLATES,
  PlaylistCoverArt,
  getDefaultCoverTemplate,
  resolvePlaylistCoverConfig,
} from './PlaylistCoverArt';
import { encodeZonedShareCode, formatTime } from '../utils/lyricsEngine';
import { ImageCropperModal } from './ImageCropperModal';

interface MixPlaylistDrawerProps {
  mix: MixCollection | null;
  currentTrackId?: string;
  likedKeys: Set<string>;
  playlistCoverConfigs?: Record<string, PlaylistCoverConfig>;
  playlistCovers?: Record<string, string>;
  lightMode?: boolean;
  recommendationInjector: boolean;
  onToggleRecommendationInjector: () => void;
  onToggleVisibility?: (playlistName: string, next: PlaylistVisibility) => void;
  onRenamePlaylist?: (oldName: string, newName: string) => void;
  onUpdatePlaylistCover?: (mixId: string, playlistName: string, coverDataUrl: string | null) => void;
  onUpdatePlaylistCoverConfig?: (
    mixId: string,
    playlistName: string,
    config: PlaylistCoverConfig | null
  ) => void;
  onBulkSyncPlaylist?: (mix: MixCollection) => Promise<void>;
  onReorderTracks?: (mix: MixCollection, fromIdx: number, toIdx: number) => void;
  onRemoveTrack?: (mix: MixCollection, track: Track) => void;
  onPlayNext?: (track: Track) => void;
  onAddToPlaylist?: (track: Track) => void;
  onGoToArtist?: (artist: string) => void;
  onFetchTrackCover?: (track: Track) => void;
  onEnsureDriveCover?: (track: Track) => void;
  motionLoopUrls?: Record<string, string>;
  onSetTrackMotionLoop?: (track: Track, file: File | null) => void;
  onToast?: (msg: string) => void;
  onClose: () => void;
  onPlayAll: (tracks: Track[], shuffle: boolean, startIndex?: number) => void;
  onToggleLike: (track: Track) => void;
}

export const MixPlaylistDrawer: React.FC<MixPlaylistDrawerProps> = ({
  mix,
  currentTrackId,
  likedKeys,
  playlistCoverConfigs = {},
  playlistCovers = {},
  lightMode = false,
  recommendationInjector,
  onToggleRecommendationInjector,
  onToggleVisibility,
  onRenamePlaylist,
  onUpdatePlaylistCover,
  onUpdatePlaylistCoverConfig,
  onBulkSyncPlaylist,
  onReorderTracks,
  onRemoveTrack,
  onPlayNext,
  onAddToPlaylist,
  onGoToArtist,
  onFetchTrackCover,
  onEnsureDriveCover,
  motionLoopUrls,
  onSetTrackMotionLoop,
  onToast,
  onClose,
  onPlayAll,
  onToggleLike,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [coverEditorOpen, setCoverEditorOpen] = useState(false);
  const [draftCoverTheme, setDraftCoverTheme] = useState<PlaylistCoverTheme>('burgundy');
  const [copiedShare, setCopiedShare] = useState(false);
  const [bulkSyncing, setBulkSyncing] = useState(false);
  const [optionsTrack, setOptionsTrack] = useState<Track | null>(null);
  const [cropCoverSrc, setCropCoverSrc] = useState<string | null>(null);

  // Differentiated drag-to-reorder (~250ms hold + move) vs long-press options (~650ms hold without move)
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const dragTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const pointerOriginRef = useRef<{ x: number; y: number; idx: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const motionLoopInputRef = useRef<HTMLInputElement | null>(null);
  const motionLoopTargetRef = useRef<Track | null>(null);
  const listContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!mix || !onEnsureDriveCover || !listContainerRef.current) return;
    const container = listContainerRef.current;
    const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-drive-cover-idx]'));
    if (rows.length === 0) return;

    if (typeof IntersectionObserver === 'undefined') {
      mix.tracks.slice(0, 12).forEach((t) => {
        if (t.driveFileId && !t.hasOfficialCover) onEnsureDriveCover(t);
      });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const idx = Number((entry.target as HTMLElement).dataset.driveCoverIdx);
          const t = mix.tracks[idx];
          if (t && t.driveFileId && !t.hasOfficialCover) {
            onEnsureDriveCover(t);
          }
          observer.unobserve(entry.target);
        }
      },
      { root: null, rootMargin: '160px 0px', threshold: 0.01 }
    );

    rows.forEach((row) => observer.observe(row));
    return () => observer.disconnect();
  }, [mix, onEnsureDriveCover]);

  if (!mix) return null;

  const isCustomPlaylist = mix.kind === 'playlist' && mix.id.startsWith('pl-');
  const isFolderPlaylist = mix.kind === 'folder';
  const showPlaylistMenu = Boolean(
    isCustomPlaylist ||
      isFolderPlaylist ||
      mix.kind === 'playlist' ||
      mix.kind === 'smart' ||
      mix.kind === 'mood' ||
      mix.kind === 'genre'
  );
  const visibility: PlaylistVisibility = mix.visibility || 'private';

  const resolvedCover = resolvePlaylistCoverConfig(
    mix.id,
    mix.title,
    playlistCoverConfigs,
    playlistCovers,
    mix.coverConfig?.templateId || getDefaultCoverTemplate(mix.title || mix.id)
  );
  const activeCoverTheme: PlaylistCoverTheme =
    playlistCoverConfigs[mix.id]?.theme ||
    playlistCoverConfigs[mix.title]?.theme ||
    mix.coverConfig?.theme ||
    resolvedCover.theme;
  const activeCoverTemplate: PlaylistCoverTemplateId =
    playlistCoverConfigs[mix.id]?.templateId ||
    playlistCoverConfigs[mix.title]?.templateId ||
    mix.coverConfig?.templateId ||
    resolvedCover.templateId;
  const activeCustomImage = resolvedCover.customImage;

  const openCoverEditor = () => {
    setDraftCoverTheme(activeCoverTheme);
    setCoverEditorOpen(true);
    setMenuOpen(false);
  };

  const applyCoverTemplate = (templateId: PlaylistCoverTemplateId, themeOverride?: PlaylistCoverTheme) => {
    const nextTheme = themeOverride || draftCoverTheme;
    if (onUpdatePlaylistCoverConfig) {
      onUpdatePlaylistCoverConfig(mix.id, mix.title, {
        templateId,
        theme: nextTheme,
        customImage: null,
      });
    } else if (onUpdatePlaylistCover) {
      onUpdatePlaylistCover(mix.id, mix.title, null);
    }
  };

  const applyCoverTheme = (nextTheme: PlaylistCoverTheme) => {
    setDraftCoverTheme(nextTheme);
    if (onUpdatePlaylistCoverConfig) {
      onUpdatePlaylistCoverConfig(mix.id, mix.title, {
        templateId: activeCoverTemplate,
        theme: nextTheme,
        customImage: null,
      });
    }
  };

  const resetCoverToDefault = () => {
    setDraftCoverTheme('burgundy');
    if (onUpdatePlaylistCoverConfig) {
      onUpdatePlaylistCoverConfig(mix.id, mix.title, null);
    } else if (onUpdatePlaylistCover) {
      onUpdatePlaylistCover(mix.id, mix.title, null);
    }
    setMenuOpen(false);
  };

  const clearGestureTimers = () => {
    if (dragTimerRef.current) {
      window.clearTimeout(dragTimerRef.current);
      dragTimerRef.current = null;
    }
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleRowPointerDown = (e: React.PointerEvent, idx: number, track: Track) => {
    if ((e.target as HTMLElement).closest('button[data-row-action="true"]')) return;
    clearGestureTimers();
    suppressClickRef.current = false;
    pointerOriginRef.current = { x: e.clientX, y: e.clientY, idx, moved: false };

    // ~250ms arm drag-to-reorder
    dragTimerRef.current = window.setTimeout(() => {
      if (pointerOriginRef.current && !pointerOriginRef.current.moved) {
        // Ready for vertical drag; if user moves vertically > 10px, drag starts
      }
    }, 240);

    // ~650ms without movement opens matte Track Options mini-menu
    longPressTimerRef.current = window.setTimeout(() => {
      if (pointerOriginRef.current && !pointerOriginRef.current.moved && draggingIdx === null) {
        suppressClickRef.current = true;
        setOptionsTrack(track);
      }
    }, 650);
  };

  const handleRowPointerMove = (e: React.PointerEvent) => {
    const origin = pointerOriginRef.current;
    if (!origin) return;
    const dx = Math.abs(e.clientX - origin.x);
    const dy = Math.abs(e.clientY - origin.y);

    if (dx > 10 || dy > 10) {
      origin.moved = true;
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      // If vertical movement after drag arm, activate reorder drag
      if (draggingIdx === null && dy > 14 && dy > dx && onReorderTracks && mix.tracks.length > 1) {
        suppressClickRef.current = true;
        setDraggingIdx(origin.idx);
        setDragOverIdx(origin.idx);
      }
    }

    if (draggingIdx !== null) {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const row = el?.closest<HTMLElement>('[data-playlist-row-idx]');
      if (row) {
        const over = Number(row.dataset.playlistRowIdx);
        if (Number.isFinite(over) && over !== dragOverIdx) {
          setDragOverIdx(over);
        }
      }
    }
  };

  const handleRowPointerUp = () => {
    clearGestureTimers();
    if (draggingIdx !== null && dragOverIdx !== null && draggingIdx !== dragOverIdx && onReorderTracks) {
      onReorderTracks(mix, draggingIdx, dragOverIdx);
    }
    pointerOriginRef.current = null;
    setDraggingIdx(null);
    setDragOverIdx(null);
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 80);
  };

  const handleCopyShareCode = async () => {
    const payload: PublicPlaylistShare = {
      version: 1,
      name: mix.title,
      visibility: 'public',
      tracks: mix.tracks.map((t) => ({
        title: t.title,
        artist: t.artist,
        album: t.album,
        duration: t.duration,
      })),
    };
    const code = encodeZonedShareCode(payload);
    try {
      await navigator.clipboard.writeText(code);
      setCopiedShare(true);
      onToast?.('Copied 1-tap Zoned Share Code!');
      setTimeout(() => setCopiedShare(false), 2200);
    } catch {
      const blob = new Blob([code], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${mix.title.replace(/[^a-z0-9_-]/gi, '_')}.zoned.txt`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setCopiedShare(true);
      onToast?.('Downloaded Zoned Share Code file.');
      setTimeout(() => setCopiedShare(false), 2200);
    }
    setMenuOpen(false);
  };

  const handleUploadCover = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || (!onUpdatePlaylistCoverConfig && !onUpdatePlaylistCover)) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropCoverSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
    setMenuOpen(false);
  };

  const handleApplyCroppedCover = (croppedDataUrl: string) => {
    if (onUpdatePlaylistCoverConfig) {
      onUpdatePlaylistCoverConfig(mix.id, mix.title, {
        templateId: activeCoverTemplate,
        theme: draftCoverTheme,
        customImage: croppedDataUrl,
      });
    } else if (onUpdatePlaylistCover) {
      onUpdatePlaylistCover(mix.id, mix.title, croppedDataUrl);
    }
    setCropCoverSrc(null);
    setCoverEditorOpen(false);
  };

  return (
    <div
      data-testid="mix-playlist-drawer"
      className="fixed inset-0 z-[35] h-[100dvh] w-full z-player-backdrop flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`${mix.title} full-screen playlist view`}
    >
      {/* Hidden cover upload input */}
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleUploadCover}
      />

      {/* Hidden per-track Motion Loop (.mp4/.webm) input */}
      <input
        ref={motionLoopInputRef}
        type="file"
        accept="video/mp4,video/webm,.mp4,.webm"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const target = motionLoopTargetRef.current;
          if (file && target && onSetTrackMotionLoop) {
            onSetTrackMotionLoop(target, file);
          }
          e.target.value = '';
          motionLoopTargetRef.current = null;
        }}
      />

      {/* Top sticky navigation bar */}
      <div className="flex items-center justify-between px-4 sm:px-6 pt-4 pb-3 border-b border-white/[0.06] bg-[#0D0D10] shrink-0 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back from playlist"
          className="min-h-[40px] px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium flex items-center gap-1.5"
        >
          <ChevronLeft size={16} />
          <span>Back</span>
        </button>

        <span className="font-mono-num text-[11px] uppercase tracking-[0.2em] text-[#C2465C] truncate px-2">
          {mix.subtitle}
        </span>

        {showPlaylistMenu ? (
          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              data-testid="playlist-more-menu-btn"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Playlist options"
              className="min-h-[40px] min-w-[40px] rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center"
            >
              <MoreVertical size={18} />
            </button>

            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setMenuOpen(false)}
                />
                <div
                  data-testid="playlist-more-menu"
                  className="absolute right-0 top-12 z-50 w-64 rounded-2xl bg-[#141418] border border-white/[0.1] p-1.5 shadow-2xl space-y-0.5"
                >
                  {isCustomPlaylist && onRenamePlaylist && (
                    <button
                      type="button"
                      onClick={() => {
                        setRenameDraft(mix.title);
                        setRenameOpen(true);
                        setMenuOpen(false);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] text-left text-xs text-zinc-200 flex items-center gap-2.5"
                    >
                      <Edit3 size={14} className="text-[#C2465C]" />
                      <span>Edit Name</span>
                    </button>
                  )}

                  {(onUpdatePlaylistCoverConfig || onUpdatePlaylistCover) && (
                    <>
                      <button
                        type="button"
                        data-testid="playlist-edit-cover-btn"
                        onClick={openCoverEditor}
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] text-left text-xs text-zinc-200 flex items-center gap-2.5"
                      >
                        <ImageIcon size={14} className="text-[#C2465C]" />
                        <span>Edit Cover</span>
                      </button>
                      <button
                        type="button"
                        onClick={resetCoverToDefault}
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] text-left text-xs text-zinc-300 flex items-center gap-2.5"
                      >
                        <RotateCcw size={14} className="text-zinc-400" />
                        <span>Reset Cover to Default</span>
                      </button>
                    </>
                  )}

                  {isCustomPlaylist && onToggleVisibility && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleVisibility(mix.title, visibility === 'public' ? 'private' : 'public');
                        setMenuOpen(false);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] text-left text-xs text-zinc-200 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2.5">
                        {visibility === 'public' ? (
                          <Globe size={14} className="text-[#C2465C]" />
                        ) : (
                          <Lock size={14} className="text-zinc-400" />
                        )}
                        <span>{visibility === 'public' ? 'Switch to Private' : 'Switch to Public'}</span>
                      </span>
                      <span className="font-mono-num text-[10px] uppercase text-zinc-400">
                        {visibility}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCopyShareCode}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] text-left text-xs text-zinc-200 flex items-center gap-2.5"
                  >
                    {copiedShare ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} className="text-[#C2465C]" />}
                    <span>Copy Share Code</span>
                  </button>

                  {onBulkSyncPlaylist && (
                    <button
                      type="button"
                      disabled={bulkSyncing}
                      onClick={async () => {
                        setMenuOpen(false);
                        setBulkSyncing(true);
                        try {
                          await onBulkSyncPlaylist(mix);
                        } finally {
                          setBulkSyncing(false);
                        }
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.07] text-left text-xs text-zinc-200 flex items-center justify-between gap-2"
                    >
                      <span className="flex items-center gap-2.5">
                        <Wand2 size={14} className="text-[#C2465C]" />
                        <span>{bulkSyncing ? 'Syncing...' : 'Bulk Sync Lyrics & Covers'}</span>
                      </span>
                      <span className="font-mono-num text-[9px] uppercase px-1.5 py-0.5 rounded bg-[#7B1E30]/50 text-[#F4D3DA]">
                        PRO
                      </span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="w-10" />
        )}
      </div>

      {/* Scrollable full-screen content */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto">
          {/* Hero header */}
          <div className="px-5 py-6 flex flex-col sm:flex-row gap-5 sm:items-end border-b border-white/[0.06] bg-[#111114]">
            <div className="relative w-36 h-36 sm:w-44 sm:h-44 shrink-0 rounded-2xl overflow-hidden group">
              <PlaylistCoverArt
                title={mix.title}
                templateId={activeCoverTemplate}
                theme={activeCoverTheme}
                lightMode={lightMode}
                customImage={activeCustomImage}
              />
              {(onUpdatePlaylistCoverConfig || onUpdatePlaylistCover) && (
                <button
                  type="button"
                  onClick={openCoverEditor}
                  aria-label="Edit playlist cover"
                  className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 border border-white/15 text-zinc-100 flex items-center justify-center opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity"
                >
                  <Edit3 size={13} />
                </button>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-[#C2465C]">
                {mix.subtitle} {isCustomPlaylist ? `• ${visibility.toUpperCase()}` : ''}
              </div>
              <h2 className="font-zoned-heading text-3xl sm:text-4xl text-zinc-100 mt-1 truncate">
                {mix.title}
              </h2>
              <p className="text-xs text-zinc-400 mt-1.5">
                {mix.tracks.length} {mix.tracks.length === 1 ? 'track' : 'tracks'} • Ready offline
                {isCustomPlaylist && visibility === 'public'
                  ? ' • Shares metadata only (Title, Artist, Album)'
                  : ''}
              </p>
              <div className="flex flex-wrap items-center gap-2.5 mt-4">
                <button
                  type="button"
                  data-testid="mix-play-all-btn"
                  onClick={() => onPlayAll(mix.tracks, false, 0)}
                  className="min-h-[42px] px-5 rounded-xl bg-[#7B1E30] hover:bg-[#912439] text-white z-accent-btn text-sm font-semibold flex items-center gap-2 transition-colors"
                >
                  <PlayIcon size={17} />
                  <span>Play All</span>
                </button>
                <button
                  type="button"
                  data-testid="mix-shuffle-btn"
                  onClick={() => onPlayAll(mix.tracks, true, 0)}
                  className="min-h-[42px] px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-zinc-100 text-sm font-medium flex items-center gap-2 transition-colors"
                >
                  <ShuffleIcon size={16} />
                  <span>Shuffle</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleRecommendationInjector}
                  aria-pressed={recommendationInjector}
                  className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    recommendationInjector
                      ? 'bg-[#7B1E30]/35 border-[#C2465C]/60 text-[#F4D3DA]'
                      : 'bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Sparkles size={14} />
                  <span>Rec Injector: {recommendationInjector ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Tracklist with drag-to-reorder & long-press Track Options */}
          <div ref={listContainerRef} className="px-3 sm:px-5 py-3 divide-y divide-white/[0.05] pb-40">
            {mix.tracks.map((track, idx) => {
              const active = track.id === currentTrackId;
              const liked = likedKeys.has(track.key);
              const isDragged = draggingIdx === idx;
              const isDropTarget = dragOverIdx === idx && draggingIdx !== null && draggingIdx !== idx;
              return (
                <div
                  key={`${track.id}-${idx}`}
                  data-playlist-row-idx={idx}
                  data-drive-cover-idx={track.driveFileId && !track.hasOfficialCover ? idx : undefined}
                  onPointerDown={(e) => handleRowPointerDown(e, idx, track)}
                  onPointerMove={handleRowPointerMove}
                  onPointerUp={handleRowPointerUp}
                  onPointerCancel={handleRowPointerUp}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setOptionsTrack(track);
                  }}
                  className={`flex items-center gap-2.5 px-2 py-2.5 rounded-xl transition-all select-none ${
                    isDragged
                      ? 'bg-[#7B1E30]/35 scale-[1.01] border border-[#C2465C]/60'
                      : isDropTarget
                      ? 'border-t-2 border-[#C2465C] bg-white/[0.05]'
                      : active
                      ? 'bg-[#7B1E30]/20'
                      : 'hover:bg-white/[0.04]'
                  }`}
                >
                  {onReorderTracks && (
                    <span
                      className="text-zinc-600 hover:text-zinc-400 cursor-grab shrink-0 touch-none"
                      title="Hold & drag to reorder"
                    >
                      <GripVertical size={15} />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (suppressClickRef.current) return;
                      onPlayAll(mix.tracks, false, idx);
                    }}
                    className="flex-1 min-w-0 flex items-center gap-3 text-left"
                  >
                    <span className="font-mono-num text-xs text-zinc-500 w-5 text-right shrink-0">
                      {idx + 1}
                    </span>
                    <img
                      src={track.cover}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-lg object-cover border border-white/[0.07] shrink-0 bg-[#16161A]"
                    />
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-sm font-medium truncate ${
                          active ? 'text-[#E37C8F]' : 'text-zinc-100'
                        }`}
                      >
                        {track.title}
                      </div>
                      <div className="text-xs text-zinc-400 truncate">
                        {track.artist} • {track.folder}
                      </div>
                    </div>
                  </button>
                  <span className="font-mono-num text-[11px] text-zinc-500 hidden sm:inline">
                    {formatTime(track.duration)}
                  </span>
                  <button
                    type="button"
                    data-row-action="true"
                    onClick={() => onToggleLike(track)}
                    aria-label={liked ? `Unlike ${track.title}` : `Like ${track.title}`}
                    className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg ${
                      liked ? 'text-[#C2465C]' : 'text-zinc-500 hover:text-zinc-200'
                    }`}
                  >
                    <HeartIcon filled={liked} size={17} />
                  </button>
                  <button
                    type="button"
                    data-row-action="true"
                    onClick={() => setOptionsTrack(track)}
                    aria-label={`More options for ${track.title}`}
                    className="min-h-[38px] min-w-[34px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-200"
                  >
                    <MoreVertical size={15} />
                  </button>
                </div>
              );
            })}
            {mix.tracks.length === 0 && (
              <div className="py-16 text-center text-xs text-zinc-500">
                No tracks in this playlist yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Portal all child modals directly to document.body at z-[85]+ so z-40 Mini-Player NEVER cuts across them */}
      {typeof document !== 'undefined' &&
        renameOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[85] flex items-center justify-center bg-black/75 p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setRenameOpen(false);
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = renameDraft.trim();
                if (clean && clean !== mix.title && onRenamePlaylist) {
                  onRenamePlaylist(mix.title, clean);
                }
                setRenameOpen(false);
              }}
              className={`w-full max-w-sm rounded-3xl border p-5 space-y-4 ${
                lightMode
                  ? 'bg-[#F7EFF1] border-[#7A182B]/20 text-[#240A10]'
                  : 'bg-[#180C11] border-white/[0.1] text-zinc-100'
              }`}
            >
              <h3 className="font-zoned-heading text-xl">Edit Playlist Name</h3>
              <input
                type="text"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                autoFocus
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none focus:border-[#7A182B] ${
                  lightMode
                    ? 'bg-[#EFE3E6] border-[#7A182B]/20 text-[#240A10]'
                    : 'bg-[#221017] border-white/[0.1] text-zinc-100'
                }`}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenameOpen(false)}
                  className={`px-4 py-2 rounded-xl text-xs font-medium ${
                    lightMode
                      ? 'bg-[#E8D8DD] text-[#240A10] hover:bg-[#DFC9D0]'
                      : 'bg-white/[0.08] text-zinc-300 hover:bg-white/[0.14]'
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!renameDraft.trim()}
                  className="px-4 py-2 rounded-xl bg-[#7A182B] disabled:opacity-40 text-xs font-semibold text-[#FBF5F7] z-accent-btn"
                >
                  Save Name
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {typeof document !== 'undefined' &&
        coverEditorOpen &&
        createPortal(
          <div
            data-testid="edit-cover-modal"
            className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Edit cover for ${mix.title}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setCoverEditorOpen(false);
            }}
          >
            <div
              className={`w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl border overflow-hidden shadow-2xl ${
                lightMode
                  ? 'bg-[#F7EFF1] border-[#7A182B]/20 text-[#240A10]'
                  : 'bg-[#170B10] border-white/[0.1] text-zinc-100'
              }`}
            >
              {/* Header */}
              <div
                className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
                  lightMode ? 'border-[#7A182B]/14' : 'border-white/[0.08]'
                }`}
              >
                <div className="min-w-0">
                  <div
                    className={`font-mono-num text-[10px] uppercase tracking-[0.2em] ${
                      lightMode ? 'text-[#7A182B]' : 'text-[#C85C72]'
                    }`}
                  >
                    Editorial Cover Studio
                  </div>
                  <h3 className="font-zoned-heading text-2xl truncate">{mix.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCoverEditorOpen(false)}
                  aria-label="Close Edit Cover"
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                    lightMode
                      ? 'bg-[#E8D8DD] hover:bg-[#DFC9D0] text-[#240A10]'
                      : 'bg-white/[0.08] hover:bg-white/[0.14] text-zinc-300 hover:text-zinc-100'
                  }`}
                >
                  <X size={16} />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-5 overflow-y-auto flex-1">
                {/* Theme Switcher Row */}
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl border ${
                    lightMode
                      ? 'bg-[#EFE3E6] border-[#7A182B]/14'
                      : 'bg-[#220F16] border-white/[0.07]'
                  }`}
                >
                  <div>
                    <div
                      className={`text-xs font-semibold ${
                        lightMode ? 'text-[#240A10]' : 'text-zinc-100'
                      }`}
                    >
                      Color Theme
                    </div>
                    <div className={`text-[11px] ${lightMode ? 'text-[#66434C]' : 'text-zinc-400'}`}>
                      Choose matte palette for this cover
                    </div>
                  </div>
                  <div
                    className={`inline-flex rounded-xl p-1 border ${
                      lightMode
                        ? 'bg-[#E8D8DD] border-[#7A182B]/16'
                        : 'bg-[#0E090B] border-white/[0.08]'
                    }`}
                    role="radiogroup"
                    aria-label="Cover color theme"
                  >
                    <button
                      type="button"
                      data-testid="cover-theme-burgundy"
                      role="radio"
                      aria-checked={draftCoverTheme === 'burgundy'}
                      onClick={() => applyCoverTheme('burgundy')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors ${
                        draftCoverTheme === 'burgundy'
                          ? 'bg-[#7A182B] text-[#FBF5F7] z-accent-btn'
                          : lightMode
                          ? 'text-[#66434C] hover:text-[#240A10]'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border"
                        style={{
                          backgroundColor: lightMode ? '#ECDCE0' : '#450F18',
                          borderColor: lightMode ? '#7B2436' : '#B66773',
                        }}
                      />
                      <span>{lightMode ? 'Blush Wash' : 'Burgundy Wash'}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="cover-theme-dark"
                      role="radio"
                      aria-checked={draftCoverTheme === 'dark'}
                      onClick={() => applyCoverTheme('dark')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors ${
                        draftCoverTheme === 'dark'
                          ? lightMode
                            ? 'bg-[#F7EFF1] text-[#240A10] border border-[#5A494E]/40 font-semibold'
                            : 'bg-[#262124] text-zinc-100 border border-[#A05A66]/50'
                          : lightMode
                          ? 'text-[#66434C] hover:text-[#240A10]'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border"
                        style={{
                          backgroundColor: lightMode ? '#E9E5E6' : '#151214',
                          borderColor: lightMode ? '#5A494E' : '#A05A66',
                        }}
                      />
                      <span>{lightMode ? 'Light Studio' : 'Dark Studio'}</span>
                    </button>
                  </div>
                </div>

                {/* 10-Template Live Visual Picker Grid */}
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <span
                      className={`font-mono-num text-[10px] uppercase tracking-[0.18em] ${
                        lightMode ? 'text-[#66434C]' : 'text-zinc-400'
                      }`}
                    >
                      10 Editorial Artwork Templates
                    </span>
                    {activeCustomImage && (
                      <span
                        className={`font-mono-num text-[10px] ${
                          lightMode ? 'text-[#7A182B]' : 'text-[#C85C72]'
                        }`}
                      >
                        Custom photo active — tap any template to switch
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    {PLAYLIST_COVER_TEMPLATES.map((tpl) => {
                      const isSelected = !activeCustomImage && activeCoverTemplate === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          data-testid={`cover-template-${tpl.id}`}
                          onClick={() => applyCoverTemplate(tpl.id)}
                          className={`group text-left rounded-2xl p-1.5 transition-all ${
                            isSelected
                              ? lightMode
                                ? 'bg-[#E8D2D8] ring-2 ring-[#7A182B]'
                                : 'bg-[#7B1E30]/30 ring-2 ring-[#C85C72]'
                              : lightMode
                              ? 'bg-[#EFE3E6] hover:bg-[#E8D8DD] ring-1 ring-[#7A182B]/14'
                              : 'bg-[#220F16] hover:bg-[#2C141D] ring-1 ring-white/[0.06]'
                          }`}
                        >
                          <div className="w-full aspect-square rounded-xl overflow-hidden">
                            <PlaylistCoverArt
                              title={mix.title}
                              templateId={tpl.id}
                              theme={draftCoverTheme}
                              lightMode={lightMode}
                              customImage={null}
                            />
                          </div>
                          <div className="mt-1.5 px-1 flex items-center justify-between gap-1">
                            <span
                              className={`text-[11px] truncate ${
                                isSelected
                                  ? lightMode
                                    ? 'text-[#240A10] font-semibold'
                                    : 'text-[#F4D3DA] font-semibold'
                                  : lightMode
                                  ? 'text-[#46232C] font-medium'
                                  : 'text-zinc-300 font-medium'
                              }`}
                            >
                              {tpl.label}
                            </span>
                            {isSelected && (
                              <Check
                                size={12}
                                className={`shrink-0 ${lightMode ? 'text-[#7A182B]' : 'text-[#C85C72]'}`}
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <div
                className={`px-5 py-3.5 border-t flex flex-wrap items-center justify-between gap-2 shrink-0 ${
                  lightMode
                    ? 'border-[#7A182B]/14 bg-[#EFE3E6]'
                    : 'border-white/[0.08] bg-[#150A0E]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="cover-upload-custom-btn"
                    onClick={() => coverInputRef.current?.click()}
                    className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition-colors ${
                      lightMode
                        ? 'bg-[#E8D8DD] hover:bg-[#DFC9D0] border-[#7A182B]/18 text-[#240A10]'
                        : 'bg-white/[0.08] hover:bg-white/[0.14] border-white/[0.09] text-zinc-100'
                    }`}
                  >
                    <Upload size={13} className={lightMode ? 'text-[#7A182B]' : 'text-[#C85C72]'} />
                    <span>Upload Custom Image</span>
                  </button>
                  <button
                    type="button"
                    data-testid="cover-reset-default-btn"
                    onClick={resetCoverToDefault}
                    className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                      lightMode
                        ? 'bg-[#F2E7EA] hover:bg-[#E8D8DD] border-[#7A182B]/14 text-[#46232C]'
                        : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.07] text-zinc-300'
                    }`}
                  >
                    <RotateCcw size={13} className={lightMode ? 'text-[#66434C]' : 'text-zinc-400'} />
                    <span>Reset to Default</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setCoverEditorOpen(false)}
                  className="min-h-[38px] px-5 rounded-xl bg-[#7A182B] hover:bg-[#912439] text-xs font-semibold text-[#FBF5F7] z-accent-btn"
                >
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Differentiated Long-Press Track Options Mini-Menu */}
      {typeof document !== 'undefined' &&
        optionsTrack &&
        createPortal(
          <div
            className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center bg-black/75 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Track options for ${optionsTrack.title}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setOptionsTrack(null);
            }}
          >
            <div
              className={`w-full max-w-sm rounded-3xl border p-4 space-y-2 ${
                lightMode
                  ? 'bg-[#F7EFF1] border-[#7A182B]/20 text-[#240A10]'
                  : 'bg-[#180C11] border-white/[0.1] text-zinc-100'
              }`}
            >
              <div
                className={`flex items-center gap-3 pb-2.5 border-b ${
                  lightMode ? 'border-[#7A182B]/14' : 'border-white/[0.08]'
                }`}
              >
                <img
                  src={optionsTrack.cover}
                  alt={optionsTrack.title}
                  className="w-11 h-11 rounded-xl object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">{optionsTrack.title}</div>
                  <div className={`text-xs truncate ${lightMode ? 'text-[#66434C]' : 'text-zinc-400'}`}>
                    {optionsTrack.artist}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOptionsTrack(null)}
                  className={`w-8 h-8 rounded-full flex items-center justify-center ${
                    lightMode ? 'bg-[#E8D8DD] text-[#240A10]' : 'bg-white/[0.08] text-zinc-300'
                  }`}
                >
                  <X size={15} />
                </button>
              </div>

              {onPlayNext && (
                <button
                  type="button"
                  onClick={() => {
                    onPlayNext(optionsTrack);
                    setOptionsTrack(null);
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-left text-xs flex items-center gap-3 ${
                    lightMode ? 'hover:bg-[#E8D8DD] text-[#240A10]' : 'hover:bg-white/[0.07] text-zinc-200'
                  }`}
                >
                  <Play size={14} className={lightMode ? 'text-[#7A182B]' : 'text-[#C85C72]'} />
                  <span>Play Next</span>
                </button>
              )}
              {onAddToPlaylist && (
                <button
                  type="button"
                  onClick={() => {
                    onAddToPlaylist(optionsTrack);
                    setOptionsTrack(null);
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-left text-xs flex items-center gap-3 ${
                    lightMode ? 'hover:bg-[#E8D8DD] text-[#240A10]' : 'hover:bg-white/[0.07] text-zinc-200'
                  }`}
                >
                  <ListMusic size={14} className={lightMode ? 'text-[#7A182B]' : 'text-[#C85C72]'} />
                  <span>Add to Playlist</span>
                </button>
              )}
              {onGoToArtist && (
                <button
                  type="button"
                  onClick={() => {
                    onGoToArtist(optionsTrack.artist);
                    setOptionsTrack(null);
                    onClose();
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-left text-xs flex items-center gap-3 ${
                    lightMode ? 'hover:bg-[#E8D8DD] text-[#240A10]' : 'hover:bg-white/[0.07] text-zinc-200'
                  }`}
                >
                  <User size={14} className={lightMode ? 'text-[#7A182B]' : 'text-[#C85C72]'} />
                  <span>Go to Artist</span>
                </button>
              )}
              {onFetchTrackCover && (
                <button
                  type="button"
                  onClick={() => {
                    onFetchTrackCover(optionsTrack);
                    setOptionsTrack(null);
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-left text-xs flex items-center justify-between ${
                    lightMode ? 'hover:bg-[#E8D8DD] text-[#240A10]' : 'hover:bg-white/[0.07] text-zinc-200'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <ImageIcon size={14} className={lightMode ? 'text-[#7A182B]' : 'text-[#C85C72]'} />
                    <span>Fetch Cover Online</span>
                  </span>
                  <span
                    className={`font-mono-num text-[9px] uppercase px-1.5 py-0.5 rounded ${
                      lightMode ? 'bg-[#E8D2D8] text-[#7A182B]' : 'bg-[#7B1E30]/50 text-[#F4D3DA]'
                    }`}
                  >
                    PRO
                  </span>
                </button>
              )}
              {onSetTrackMotionLoop && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      motionLoopTargetRef.current = optionsTrack;
                      setOptionsTrack(null);
                      motionLoopInputRef.current?.click();
                    }}
                    className={`flex-1 px-3.5 py-2.5 rounded-xl text-left text-xs flex items-center gap-3 ${
                      lightMode ? 'hover:bg-[#E8D8DD] text-[#240A10]' : 'hover:bg-white/[0.07] text-zinc-200'
                    }`}
                  >
                    <Video size={14} className={lightMode ? 'text-[#7A182B]' : 'text-[#C85C72]'} />
                    <span>
                      {motionLoopUrls?.[optionsTrack.key]
                        ? 'Replace Motion Loop (.mp4/.webm)'
                        : 'Set Motion Loop (.mp4/.webm)'}
                    </span>
                  </button>
                  {motionLoopUrls?.[optionsTrack.key] && (
                    <button
                      type="button"
                      onClick={() => {
                        onSetTrackMotionLoop(optionsTrack, null);
                        setOptionsTrack(null);
                      }}
                      className="px-2.5 py-2 rounded-xl hover:bg-red-500/15 text-[11px] text-red-500"
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}
              {isCustomPlaylist && onRemoveTrack && (
                <button
                  type="button"
                  onClick={() => {
                    onRemoveTrack(mix, optionsTrack);
                    setOptionsTrack(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl hover:bg-red-500/15 text-left text-xs text-red-500 flex items-center gap-3"
                >
                  <Trash2 size={14} />
                  <span>Remove from Playlist</span>
                </button>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Canvas Drag-and-Zoom Image Cropper for Custom Playlist Cover */}
      {typeof document !== 'undefined' &&
        cropCoverSrc &&
        createPortal(
          <ImageCropperModal
            open={Boolean(cropCoverSrc)}
            imageSrc={cropCoverSrc}
            shape="square"
            title="Crop Playlist Cover"
            lightMode={lightMode}
            onCancel={() => setCropCoverSrc(null)}
            onApply={handleApplyCroppedCover}
          />,
          document.body
        )}
    </div>
  );
};
