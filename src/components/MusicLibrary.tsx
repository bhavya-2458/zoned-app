import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cloud,
  Download,
  FolderOpen,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Import,
  Lock,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  MixCollection,
  PlaylistCoverConfig,
  PlaylistVisibility,
  PublicPlaylistShare,
  Track,
  WishlistItem,
} from '../types';
import { GoogleGIcon, HeartIcon, PlayIcon, StarIcon } from './Icons';
import {
  PlaylistCoverArt,
  assignUniqueCoverTemplates,
  resolvePlaylistCoverConfig,
} from './PlaylistCoverArt';
import { withThemeCover } from '../services/dataProvider';
import { parseImportedPlaylist } from '../utils/lyricsEngine';

interface DriveDiagnostic {
  reason: string;
  message: string;
  actionHint: string;
}

interface MusicLibraryProps {
  tracks: Track[];
  likedKeys: Set<string>;
  wishlist: WishlistItem[];
  playlists: Record<string, string[]>;
  playlistVisibility: Record<string, PlaylistVisibility>;
  playlistCovers?: Record<string, string>;
  playlistCoverConfigs?: Record<string, PlaylistCoverConfig>;
  lightMode: boolean;
  driveConnected: boolean;
  driveEmail?: string | null;
  driveDiagnostic?: DriveDiagnostic | null;
  driveScanSummary?: string | null;
  driveSubfolders?: Array<{ id: string; name: string; path: string; underMusic: boolean }>;
  selectedDriveFolders?: string[];
  onToggleDriveFolder?: (folderId: string) => void;
  onRefreshDriveFolders?: () => Promise<void>;
  onConnectDrive: (forceConsent?: boolean) => void;
  onSyncDriveFolder: () => Promise<void>;
  onPickZeroCasaDrive: () => Promise<void>;
  onDeleteDriveTrack: (track: Track) => Promise<void>;
  onImportLocalFiles: (files: FileList, pinOffline: boolean) => Promise<void>;
  onCreatePlaylist: (name: string, trackKeys: string[], visibility: PlaylistVisibility) => void;
  onImportPublicPlaylist: (payload: PublicPlaylistShare) => Promise<void>;
  onOpenMix: (mix: MixCollection) => void;
  onPlayTrack: (track: Track, list: Track[]) => void;
  onRemoveWishlist: (id: string) => void;
  onAssignFolder: (trackId: string, folder: string) => void;
  onApplyTrackCover: (trackId: string, coverUrl: string) => void;
  onOpenSettings: () => void;
  userInitial: string;
  userAvatar?: string;
}

type LibSection = 'all' | 'wishlist' | 'cloud' | 'tools';

export const MusicLibrary: React.FC<MusicLibraryProps> = ({
  tracks,
  likedKeys,
  wishlist,
  playlists,
  playlistVisibility,
  playlistCovers = {},
  playlistCoverConfigs = {},
  lightMode,
  driveConnected,
  driveEmail,
  driveDiagnostic,
  driveScanSummary,
  driveSubfolders = [],
  selectedDriveFolders = [],
  onToggleDriveFolder,
  onRefreshDriveFolders,
  onConnectDrive,
  onSyncDriveFolder,
  onPickZeroCasaDrive,
  onDeleteDriveTrack,
  onImportLocalFiles,
  onCreatePlaylist,
  onImportPublicPlaylist,
  onOpenMix,
  onPlayTrack,
  onRemoveWishlist,
  onAssignFolder,
  onApplyTrackCover,
  onOpenSettings,
  userInitial,
  userAvatar,
}) => {
  const [section, setSection] = useState<LibSection>('all');
  const [pinOffline, setPinOffline] = useState(true);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newPlName, setNewPlName] = useState('');
  const [newPlVisibility, setNewPlVisibility] = useState<PlaylistVisibility>('private');
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [importError, setImportError] = useState('');
  const [importing, setImporting] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [confirmDeleteTrack, setConfirmDeleteTrack] = useState<Track | null>(null);
  const [coverCandidates, setCoverCandidates] = useState<Record<string, Array<{ art_url: string; track: string; artist: string }>>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const playlistFileRef = useRef<HTMLInputElement | null>(null);

  const folders = useMemo(() => {
    const map = new Map<string, Track[]>();
    for (const t of tracks) {
      const list = map.get(t.folder) || [];
      list.push(t);
      map.set(t.folder, list);
    }
    return Array.from(map.entries());
  }, [tracks]);

  const allocatedCollectionTemplates = useMemo(() => {
    const items: Array<{ id: string; title: string }> = [
      ...folders.map(([folderName]) => ({ id: `folder-${folderName}`, title: folderName })),
      ...Object.keys(playlists).map((plName) => ({ id: `pl-${plName}`, title: plName })),
    ];
    return assignUniqueCoverTemplates(items, playlistCoverConfigs);
  }, [folders, playlists, playlistCoverConfigs]);

  const likedTracks = useMemo(
    () => tracks.filter((t) => likedKeys.has(t.key)),
    [tracks, likedKeys]
  );

  const cloudTracks = useMemo(() => tracks.filter((t) => t.isCloud), [tracks]);
  const recentDownloads = useMemo(() => tracks.filter((t) => t.isLocalFile), [tracks]);

  const exportWishlist = (format: 'csv' | 'txt') => {
    const content =
      format === 'csv'
        ? ['Title,Artist,Album', ...wishlist.map((w) => `"${w.title.replace(/"/g, '""')}","${w.artist.replace(/"/g, '""')}","${w.album.replace(/"/g, '""')}"`)].join('\n')
        : wishlist.map((w) => `${w.artist} - ${w.title}`).join('\n');
    const blob = new Blob([content], { type: format === 'csv' ? 'text/csv' : 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zoned_wishlist.${format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const fetchCoverSuggestions = async (t: Track) => {
    try {
      const res = await fetch(`/api/itunes/search?q=${encodeURIComponent(`${t.title} ${t.artist}`)}&limit=4`);
      const data = await res.json();
      setCoverCandidates((prev) => ({
        ...prev,
        [t.id]: (data.results || []).map((r: any) => ({
          art_url: r.cover,
          track: r.title,
          artist: r.artist,
        })),
      }));
    } catch {
      // ignore offline
    }
  };

  const toggleSelectTrack = (key: string) => {
    setSelectedKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlName.trim()) return;
    onCreatePlaylist(newPlName.trim(), selectedKeys, newPlVisibility);
    setNewPlName('');
    setSelectedKeys([]);
    setNewPlVisibility('private');
    setCreateModalOpen(false);
  };

  const handleImportSubmit = async (overrideText?: string, fileName?: string) => {
    setImportError('');
    const sourceText = (overrideText ?? importJson).trim();
    const parsed = parseImportedPlaylist(sourceText, fileName);
    if (!parsed || parsed.tracks.length === 0) {
      setImportError('Paste a Zoned Share Code (ZONED1:...), or upload a .csv / .m3u playlist file.');
      return;
    }
    try {
      setImporting(true);
      await onImportPublicPlaylist({
        version: 1,
        name: parsed.name,
        visibility: 'public',
        tracks: parsed.tracks,
      });
      setImportJson('');
      setImportModalOpen(false);
    } catch {
      setImportError('Could not import playlist. Check your share code or file format.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6 pb-6">
      {/* Top-level Local Audio File Input (accessible from Library header & Space Saver tab) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".mp3,.m4a,.flac,.ogg,.wav,audio/*"
        multiple
        className="hidden"
        onChange={async (e) => {
          if (e.target.files && e.target.files.length > 0) {
            await onImportLocalFiles(e.target.files, pinOffline);
            e.target.value = '';
          }
        }}
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-zoned-heading text-2xl sm:text-3xl text-zinc-100">Your Library</h1>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            data-testid="library-add-local-audio-btn"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[38px] px-3 rounded-full bg-white/[0.06] hover:bg-[#7B1E30]/45 border border-white/[0.1] hover:border-[#C2465C]/50 text-xs font-medium text-zinc-100 flex items-center gap-1.5 transition-colors"
            title="Add local MP3, M4A, FLAC, OGG, or WAV audio files with automatic ID3 art & lyrics"
          >
            <Upload size={13} className="text-[#C2465C]" />
            <span>Add Local Audio</span>
          </button>
          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="min-h-[38px] px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200 flex items-center gap-1"
            title="Import a Public Playlist (metadata only)"
          >
            <Import size={13} />
            <span className="hidden sm:inline">Import</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="min-h-[38px] px-3.5 rounded-full bg-[#7B1E30] hover:bg-[#912439] text-white z-accent-btn text-xs font-semibold flex items-center gap-1"
          >
            <Plus size={14} />
            <span>Playlist</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            className="w-10 h-10 rounded-full overflow-hidden border border-white/[0.12] bg-[#1A1A1F] text-sm font-semibold text-zinc-100 flex items-center justify-center shrink-0"
          >
            {userAvatar ? (
              <img src={userAvatar} alt="Profile" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              <span>{userInitial}</span>
            )}
          </button>
        </div>
      </div>

      {/* Section Switcher */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {(
          [
            ['all', 'Collections & Folders'],
            ['wishlist', `Wishlist (${wishlist.length})`],
            ['cloud', 'Space Saver / Drive'],
            ['tools', 'Organizer & Covers'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSection(k)}
            className={`shrink-0 min-h-[36px] px-3.5 rounded-full text-xs font-medium border transition-colors ${
              section === k
                ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                : 'bg-[#111114] border-white/[0.08] text-zinc-400 hover:text-zinc-100'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* Section 1: Collections & Folders */}
      {section === 'all' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Liked Songs */}
            <button
              type="button"
              onClick={() =>
                onOpenMix({
                  id: 'lib-liked',
                  title: 'Liked Songs',
                  subtitle: 'PLAYLIST',
                  kind: 'playlist',
                  cover: withThemeCover('/api/mix_cover/playlist/liked?title=Liked%20Songs&sub=PLAYLIST', lightMode),
                  tracks: likedTracks,
                })
              }
              className="flex items-center gap-3.5 p-3 rounded-2xl bg-[#161114] hover:bg-[#1E1418] border border-[#7B1E30]/45 text-left"
            >
              <div className="w-14 h-14 rounded-xl bg-[#7B1E30] text-white z-accent-btn flex items-center justify-center shrink-0">
                <HeartIcon filled size={24} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-zoned-heading text-lg text-zinc-100 truncate">Liked Songs</div>
                <div className="text-xs text-zinc-400 font-mono-num">{likedTracks.length} songs</div>
              </div>
            </button>

            {/* Wishlist Card */}
            <button
              type="button"
              onClick={() => setSection('wishlist')}
              className="flex items-center gap-3.5 p-3 rounded-2xl bg-[#161114] hover:bg-[#1E1418] border border-[#7B1E30]/45 text-left"
            >
              <div className="w-14 h-14 rounded-xl bg-[#4B1420] text-[#F2B8C3] z-accent-btn flex items-center justify-center shrink-0">
                <StarIcon filled size={24} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-zoned-heading text-lg text-zinc-100 truncate">Wishlist</div>
                <div className="text-xs text-zinc-400 font-mono-num">
                  {wishlist.length} saved • Export CSV/TXT
                </div>
              </div>
            </button>
          </div>

          {/* Custom Playlists — 2-column square-cover-in-rectangle-card grid identical to Folder Playlists */}
          {Object.keys(playlists).length > 0 && (
            <div data-testid="custom-playlists-grid-section">
              <div className="flex items-baseline justify-between mb-3">
                <h2 className="font-zoned-heading text-xl text-zinc-100">Custom Playlists</h2>
                <span className="font-mono-num text-[10px] uppercase tracking-widest text-zinc-500">
                  YOUR CURATED MIXES
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {Object.entries(playlists).map(([plName, keys]) => {
                  const plTracks = tracks.filter((t) => keys.includes(t.key));
                  const vis = playlistVisibility[plName] || 'private';
                  const plId = `pl-${plName}`;
                  const resolvedCover = resolvePlaylistCoverConfig(
                    plId,
                    plName,
                    playlistCoverConfigs,
                    playlistCovers,
                    allocatedCollectionTemplates[plId]
                  );
                  const plFallbackCover =
                    resolvedCover.customImage ||
                    withThemeCover(
                      `/api/mix_cover/playlist/${encodeURIComponent(plName)}?title=${encodeURIComponent(plName)}&sub=PLAYLIST`,
                      lightMode
                    );
                  return (
                    <button
                      key={plName}
                      type="button"
                      onClick={() =>
                        onOpenMix({
                          id: plId,
                          title: plName,
                          subtitle: 'CUSTOM PLAYLIST',
                          kind: 'playlist',
                          visibility: vis,
                          cover: plFallbackCover,
                          coverConfig: resolvedCover,
                          tracks: plTracks,
                        })
                      }
                      className="text-left p-3 rounded-2xl bg-[#111114] hover:bg-[#16161B] border border-white/[0.07] hover:border-[#C2465C]/40 transition-colors"
                    >
                      <div className="w-full aspect-square rounded-xl overflow-hidden">
                        <PlaylistCoverArt
                          title={plName}
                          templateId={resolvedCover.templateId}
                          theme={resolvedCover.theme}
                          lightMode={lightMode}
                          customImage={resolvedCover.customImage}
                        />
                      </div>
                      <div className="flex items-center gap-1.5 mt-2.5">
                        <span className="font-zoned-heading text-base text-zinc-100 truncate">
                          {plName}
                        </span>
                        {vis === 'public' ? (
                          <Globe size={12} className="text-[#C2465C] shrink-0" />
                        ) : (
                          <Lock size={12} className="text-zinc-500 shrink-0" />
                        )}
                      </div>
                      <div className="text-xs text-zinc-400 font-mono-num">
                        {plTracks.length} songs • {vis === 'public' ? 'Public' : 'Private'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Folder Playlists (English, Hindi, Asian, Gujarati, etc.) */}
          <div>
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="font-zoned-heading text-xl text-zinc-100">Folder Playlists</h2>
              <span className="font-mono-num text-[10px] uppercase tracking-widest text-zinc-500">
                LOCAL &amp; DRIVE FOLDERS
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {folders.map(([folderName, fTracks]) => {
                const folderId = `folder-${folderName}`;
                const resolvedCover = resolvePlaylistCoverConfig(
                  folderId,
                  folderName,
                  playlistCoverConfigs,
                  playlistCovers,
                  allocatedCollectionTemplates[folderId]
                );
                const folderFallbackCover =
                  resolvedCover.customImage ||
                  withThemeCover(
                    `/api/mix_cover/folder/${encodeURIComponent(folderName)}?title=${encodeURIComponent(folderName)}&sub=${encodeURIComponent(`${fTracks.length} SONGS`)}`,
                    lightMode
                  );
                return (
                  <button
                    key={folderName}
                    type="button"
                    onClick={() =>
                      onOpenMix({
                        id: folderId,
                        title: folderName,
                        subtitle: 'FOLDER PLAYLIST',
                        kind: 'folder',
                        cover: folderFallbackCover,
                        coverConfig: resolvedCover,
                        tracks: fTracks,
                      })
                    }
                    className="text-left p-3 rounded-2xl bg-[#111114] hover:bg-[#16161B] border border-white/[0.07] hover:border-[#C2465C]/40 transition-colors"
                  >
                    <div className="w-full aspect-square rounded-xl overflow-hidden">
                      <PlaylistCoverArt
                        title={folderName}
                        templateId={resolvedCover.templateId}
                        theme={resolvedCover.theme}
                        lightMode={lightMode}
                        customImage={resolvedCover.customImage}
                      />
                    </div>
                    <div className="font-zoned-heading text-base text-zinc-100 mt-2.5 truncate">
                      {folderName}
                    </div>
                    <div className="font-mono-num text-[11px] text-zinc-400">
                      {fTracks.length} tracks
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Section 2: Wishlist */}
      {section === 'wishlist' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-[#4B1420]/55 border border-[#C2465C]/30 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-12 h-12 rounded-xl bg-[#7B1E30] text-[#F4D3DA] z-accent-btn flex items-center justify-center">
                <StarIcon filled size={24} />
              </span>
              <div>
                <h2 className="font-zoned-heading text-xl text-white">Wishlist</h2>
                <p className="text-xs text-zinc-300">
                  Saved from Online Flow, Discover &amp; World Charts
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportWishlist('csv')}
                className="min-h-[38px] px-3 rounded-xl bg-black/40 border border-white/15 text-xs font-medium text-white flex items-center gap-1.5"
              >
                <Download size={14} />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => exportWishlist('txt')}
                className="min-h-[38px] px-3 rounded-xl bg-black/40 border border-white/15 text-xs font-medium text-white"
              >
                Export TXT
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {wishlist.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 p-2.5 rounded-xl bg-[#111114] border border-white/[0.06]"
              >
                <img
                  src={withThemeCover(item.cover, lightMode)}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-lg object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-zinc-100 truncate">{item.title}</div>
                  <div className="text-xs text-zinc-400 truncate">{item.artist}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveWishlist(item.id)}
                  aria-label={`Remove ${item.title} from Wishlist`}
                  className="min-h-[38px] min-w-[38px] rounded-lg text-zinc-400 hover:text-red-400 flex items-center justify-center"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            {wishlist.length === 0 && (
              <div className="py-10 text-center text-xs text-zinc-500 rounded-2xl bg-[#111114] border border-white/[0.06]">
                Star songs in Online Flow or Discover to build your Wishlist.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Section 3: Space Saver / BYOD Google Drive + Zero-CASA + Local Device File Picker */}
      {section === 'cloud' && (
        <div className="space-y-4">
          {/* Local Device File Picker + IndexedDB Offline Pinning */}
          <div className="p-4 rounded-2xl bg-[#111114] border border-white/[0.07] space-y-3">
            <div className="flex items-center gap-2.5">
              <HardDrive size={18} className="text-[#C2465C]" />
              <h2 className="font-zoned-heading text-lg text-zinc-100">
                Local Device Audio Picker
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              Select your own local MP3, FLAC, M4A, or OGG files directly from your device. Optional IndexedDB pinning keeps them playable offline.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pinOffline}
                  onChange={(e) => setPinOffline(e.target.checked)}
                  className="accent-[#7B1E30] w-4 h-4"
                />
                <span>Pin selected files offline in IndexedDB</span>
              </label>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[40px] px-4 rounded-xl bg-[#7B1E30] hover:bg-[#8E2438] text-white z-accent-btn text-xs font-semibold flex items-center gap-2"
              >
                <Upload size={14} />
                <span>Pick Local Audio Files</span>
              </button>
            </div>
          </div>

          {/* Bring-Your-Own-Drive (BYOD) Zoned_Cloud + Zero-CASA Picker */}
          <div className="p-4 rounded-2xl bg-[#111114] border border-white/[0.07] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Cloud size={18} className="text-[#C2465C]" />
                <div>
                  <h2 className="font-zoned-heading text-lg text-zinc-100">
                    Google Drive • Zoned_Cloud
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {driveConnected
                      ? `Connected as ${driveEmail || 'Google User'}`
                      : 'Recursively scans Zoned_Cloud & subfolders (English, Hindi, Asian, Gujarati) + pairs .lrc lyrics.'}
                  </p>
                </div>
              </div>
            </div>

            {driveScanSummary && (
              <div className="px-3 py-2 rounded-xl bg-[#7B1E30]/15 border border-[#C2465C]/30 text-xs text-zinc-200 font-mono-num">
                {driveScanSummary}
              </div>
            )}

            {driveDiagnostic && (
              <div className="p-3 rounded-xl bg-[#2A1217] border border-[#C2465C]/45 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F4D3DA]">
                  <AlertTriangle size={14} className="text-[#C2465C] shrink-0" />
                  <span>{driveDiagnostic.message}</span>
                </div>
                <p className="text-[11px] text-zinc-300 leading-relaxed">{driveDiagnostic.actionHint}</p>
                <button
                  type="button"
                  onClick={() => onConnectDrive(true)}
                  className="mt-1 px-3 py-1.5 rounded-lg bg-[#7B1E30] text-white z-accent-btn text-[11px] font-semibold"
                >
                  Re-grant Drive Permissions
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {!driveConnected ? (
                <button
                  type="button"
                  onClick={() => onConnectDrive(true)}
                  className="min-h-[42px] px-4 rounded-xl bg-white text-zinc-900 hover:bg-zinc-100 text-xs font-semibold flex items-center gap-2.5"
                >
                  <GoogleGIcon size={16} />
                  <span>Sign in with Google</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={driveBusy}
                    onClick={async () => {
                      setDriveBusy(true);
                      try {
                        await onSyncDriveFolder();
                      } finally {
                        setDriveBusy(false);
                      }
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-[#7B1E30] hover:bg-[#912439] disabled:opacity-50 text-white z-accent-btn text-xs font-semibold"
                  >
                    {driveBusy ? 'Scanning Folders...' : 'Scan Selected Folders'}
                  </button>
                  {onRefreshDriveFolders && (
                    <button
                      type="button"
                      disabled={driveBusy}
                      onClick={async () => {
                        setDriveBusy(true);
                        try {
                          await onRefreshDriveFolders();
                        } finally {
                          setDriveBusy(false);
                        }
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-zinc-200 text-xs font-medium"
                    >
                      Choose Drive Folders
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={driveBusy}
                    onClick={async () => {
                      setDriveBusy(true);
                      try {
                        await onPickZeroCasaDrive();
                      } finally {
                        setDriveBusy(false);
                      }
                    }}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-zinc-200 text-xs font-medium"
                  >
                    Pick Drive Files (Zero-CASA)
                  </button>
                </>
              )}
            </div>

            {/* Music Drive Folder Selector (defaults to Zoned_Cloud/Music/* subfolders) */}
            {driveConnected && driveSubfolders.length > 0 && onToggleDriveFolder && (
              <div
                data-testid="drive-folder-selector"
                className="p-3 rounded-xl bg-black/35 border border-white/[0.07] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-[10px] uppercase tracking-[0.18em] text-[#C2465C]">
                    Selected Music Drive Folders
                  </span>
                  <span className="font-mono-num text-[10px] text-zinc-500">
                    {selectedDriveFolders.length > 0
                      ? `${selectedDriveFolders.length} chosen`
                      : 'Default: Zoned_Cloud/Music/*'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {driveSubfolders.map((folder) => {
                    const isChecked =
                      selectedDriveFolders.length > 0
                        ? selectedDriveFolders.includes(folder.id)
                        : folder.underMusic;
                    return (
                      <label
                        key={folder.id}
                        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-[#7B1E30]/20 border-[#C2465C]/45 text-zinc-100'
                            : 'bg-[#121216] border-white/[0.06] text-zinc-400'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => onToggleDriveFolder(folder.id)}
                          className="accent-[#7B1E30] w-3.5 h-3.5 shrink-0"
                        />
                        <FolderOpen size={13} className="text-[#C2465C] shrink-0" />
                        <span className="truncate">{folder.path}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {cloudTracks.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                {cloudTracks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center gap-3 p-2 rounded-xl bg-black/35 border border-white/[0.06]"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(t, cloudTracks)}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left"
                    >
                      <PlayIcon size={15} />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm text-zinc-100 truncate">{t.title}</div>
                        <div className="text-xs text-zinc-400 truncate">
                          {t.artist} • {t.folder} {t.lrcDriveFileId ? '• .lrc paired' : ''}{' '}
                          {t.sizeMb ? `• ${t.sizeMb} MB` : ''}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTrack(t)}
                      aria-label={`Remove ${t.title} from Drive`}
                      className="min-h-[36px] min-w-[36px] text-zinc-400 hover:text-red-400 flex items-center justify-center"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Section 4: Organizer & Missing Cover Auto-Fetcher */}
      {section === 'tools' && (
        <div className="space-y-5">
          <div className="p-4 rounded-2xl bg-[#111114] border border-white/[0.07] space-y-3">
            <div className="flex items-center gap-2">
              <FolderOpen size={17} className="text-[#C2465C]" />
              <h2 className="font-zoned-heading text-lg text-zinc-100">
                New Downloads Organizer
              </h2>
            </div>
            {recentDownloads.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Pick local files from Space Saver / Drive to classify them into English, Hindi, Asian, or Gujarati folder playlists.
              </p>
            ) : (
              <div className="space-y-2">
                {recentDownloads.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-black/30 border border-white/[0.06]"
                  >
                    <div className="min-w-0">
                      <div className="text-sm text-zinc-100 truncate">{t.title}</div>
                      <div className="text-xs text-zinc-400">Current: {t.folder}</div>
                    </div>
                    <div className="flex gap-1.5">
                      {['English', 'Hindi', 'Asian', 'Gujarati'].map((fld) => (
                        <button
                          key={fld}
                          type="button"
                          onClick={() => onAssignFolder(t.id, fld)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border ${
                            t.folder === fld
                              ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                              : 'bg-white/[0.05] border-white/[0.08] text-zinc-300'
                          }`}
                        >
                          {fld}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-[#111114] border border-white/[0.07] space-y-3">
            <div className="flex items-center gap-2">
              <ImageIcon size={17} className="text-[#C2465C]" />
              <h2 className="font-zoned-heading text-lg text-zinc-100">
                Missing Cover Auto-Fetcher
              </h2>
            </div>
            <div className="space-y-2.5">
              {tracks.slice(0, 5).map((t) => (
                <div key={t.id} className="p-2.5 rounded-xl bg-black/30 border border-white/[0.06] space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img src={t.cover} alt={t.title} referrerPolicy="no-referrer" className="w-10 h-10 rounded-lg object-cover shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm text-zinc-100 truncate">{t.title}</div>
                        <div className="text-xs text-zinc-400 truncate">{t.artist}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => fetchCoverSuggestions(t)}
                      className="min-h-[34px] px-3 rounded-lg bg-white/[0.06] hover:bg-[#7B1E30] text-xs font-medium text-zinc-200 shrink-0"
                    >
                      Find Art
                    </button>
                  </div>
                  {coverCandidates[t.id] && coverCandidates[t.id].length > 0 && (
                    <div className="flex gap-2 overflow-x-auto pt-1">
                      {coverCandidates[t.id].map((c, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onApplyTrackCover(t.id, c.art_url)}
                          className="shrink-0 w-16 text-left group"
                        >
                          <img
                            src={c.art_url}
                            alt={c.track}
                            referrerPolicy="no-referrer"
                            className="w-16 h-16 rounded-lg object-cover border border-white/10 group-hover:border-[#C2465C]"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Upgraded + Playlist Modal (Name + Private/Public + Multi-select Tracks) */}
      {createModalOpen && (
        <div
          className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Create New Playlist"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCreateModalOpen(false);
          }}
        >
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-lg max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#101014] border border-white/[0.1] overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between">
              <h3 className="font-zoned-heading text-2xl text-zinc-100">New Playlist</h3>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="w-9 h-9 rounded-full bg-white/[0.06] flex items-center justify-center text-zinc-400 hover:text-zinc-100"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
                  Playlist Name
                </label>
                <input
                  type="text"
                  required
                  value={newPlName}
                  onChange={(e) => setNewPlName(e.target.value)}
                  placeholder="e.g. Midnight Rain, Roadtrip Mix..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#17171C] border border-white/[0.09] text-sm text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-[#C2465C]"
                />
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-[#16161B] border border-white/[0.07]">
                <div>
                  <div className="text-xs font-semibold text-zinc-100">Visibility</div>
                  <div className="text-[11px] text-zinc-400">
                    Public playlists share metadata only (Title, Artist, Album).
                  </div>
                </div>
                <div className="inline-flex rounded-lg bg-[#0D0D10] p-0.5 border border-white/[0.08]">
                  {(['private', 'public'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setNewPlVisibility(v)}
                      className={`px-3 py-1.5 rounded-md text-[11px] font-semibold capitalize flex items-center gap-1 ${
                        newPlVisibility === v
                          ? 'bg-[#7B1E30] text-white z-accent-btn'
                          : 'text-zinc-400'
                      }`}
                    >
                      {v === 'public' ? <Globe size={11} /> : <Lock size={11} />}
                      <span>{v}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] uppercase tracking-wider text-zinc-400">
                    Select Tracks ({selectedKeys.length} selected)
                  </span>
                </div>
                <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
                  {tracks.map((t) => {
                    const checked = selectedKeys.includes(t.key);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => toggleSelectTrack(t.key)}
                        className={`w-full flex items-center gap-3 p-2 rounded-xl border text-left transition-colors ${
                          checked
                            ? 'bg-[#7B1E30]/20 border-[#C2465C]/50'
                            : 'bg-[#151519] border-white/[0.05] hover:bg-white/[0.04]'
                        }`}
                      >
                        <img
                          src={t.cover}
                          alt={t.title}
                          className="w-9 h-9 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-zinc-100 truncate">{t.title}</div>
                          <div className="text-[11px] text-zinc-400 truncate">
                            {t.artist} • {t.folder}
                          </div>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                              : 'border-white/20'
                          }`}
                        >
                          {checked && <Check size={12} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-white/[0.07] flex justify-end gap-2 bg-[#111115]">
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/[0.06] text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newPlName.trim()}
                className="px-5 py-2 rounded-xl bg-[#7B1E30] hover:bg-[#912439] disabled:opacity-40 text-xs font-semibold text-white z-accent-btn"
              >
                Create Playlist
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Import Public Playlist Modal — Zoned Share Code OR CSV / M3U Upload */}
      {importModalOpen && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Import Public Playlist"
          onClick={(e) => {
            if (e.target === e.currentTarget) setImportModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-3xl bg-[#101014] border border-white/[0.1] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-zoned-heading text-xl text-zinc-100">Import Playlist</h3>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-zinc-400"
              >
                <X size={15} />
              </button>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Paste a 1-tap <span className="text-zinc-200 font-medium">Zoned Share Code</span> or upload a <span className="text-zinc-200 font-medium">.csv / .m3u</span> playlist file. Owned songs link to your library; unmatched tracks play legal 30s Apple previews.
            </p>
            <textarea
              rows={4}
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
              placeholder="Paste ZONED1:... share code here"
              className="w-full p-3 rounded-xl bg-[#17171C] border border-white/[0.09] text-xs font-mono-num text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-[#C2465C]"
            />

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => playlistFileRef.current?.click()}
                className="min-h-[38px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-medium text-zinc-200 flex items-center gap-2"
              >
                <Upload size={14} className="text-[#C2465C]" />
                <span>Upload .csv / .m3u</span>
              </button>
              <input
                ref={playlistFileRef}
                type="file"
                accept=".csv,.m3u,.m3u8,.txt,.json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const text = await file.text();
                  e.target.value = '';
                  await handleImportSubmit(text, file.name);
                }}
              />
              <span className="text-[10px] text-zinc-500">Zero JSON editing needed</span>
            </div>

            {importError && <div className="text-xs text-[#E37C8F]">{importError}</div>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/[0.06] text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importing || !importJson.trim()}
                onClick={() => handleImportSubmit()}
                className="px-4 py-2 rounded-xl bg-[#7B1E30] disabled:opacity-40 text-xs font-semibold text-white z-accent-btn"
              >
                {importing ? 'Matching Tracks...' : 'Import Playlist'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Dialog Before Deleting a Google Drive File */}
      {confirmDeleteTrack && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Google Drive Deletion"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#111114] border border-white/[0.1] p-5 space-y-4">
            <h3 className="font-zoned-heading text-xl text-zinc-100">
              Delete file from Google Drive?
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              This will permanently remove <strong className="text-zinc-200">{confirmDeleteTrack.title}</strong> from your <span className="font-mono-num">Zoned_Cloud</span> folder in Google Drive.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTrack(null)}
                className="min-h-[40px] px-4 rounded-xl bg-white/[0.06] text-xs font-medium text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDeleteTrack;
                  setConfirmDeleteTrack(null);
                  await onDeleteDriveTrack(target);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-red-700 hover:bg-red-600 text-xs font-semibold text-white"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
