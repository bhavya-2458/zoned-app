import React, { useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Cloud,
  Download,
  Upload,
  RefreshCw,
  HardDrive,
  Shield,
  MessageSquarePlus,
  Sparkles,
  LogOut,
  Check,
  Smartphone,
  Pin,
  X,
} from 'lucide-react';
import type {
  AppMode,
  LyricsStyle,
  ModeSwitchSpeed,
  PipAnimationStyle,
  PipPreset,
  Track,
  ZonedPrefs,
  ZonedSettings,
} from '../types';
import { isHostEmail, APP_VERSION } from '../firebase';
import { GoogleGIcon } from './Icons';
import { ImageCropperModal, type CropShape } from './ImageCropperModal';
import { PinnedSongPickerModal } from './PinnedSongPickerModal';

interface SettingsViewProps {
  mode: AppMode;
  prefs: ZonedPrefs;
  tracks: Track[];
  user: User | null;
  driveConnected: boolean;
  termuxConnected: boolean;
  sleepRemainingSec: number | null;
  canInstallPwa: boolean;
  pwaInstalled: boolean;
  onUpdateSettings: (patch: Partial<ZonedSettings>) => void;
  onSetSleepTimer: (minutes: number | null) => void;
  onEditTaste: (kind: 'music' | 'video') => void;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onSyncDriveMedia: () => Promise<void>;
  onSavePrefsToDrive: () => Promise<void>;
  onLoadPrefsFromDrive: () => Promise<void>;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onExportCsv: () => void;
  onOpenSpaceSaver: () => void;
  onRescanLibrary: () => void;
  onInstallPwa: () => void;
  onOpenFeedback: () => void;
  onOpenHostDashboard: () => void;
  onPickZeroCasaDrive?: () => Promise<void>;
}

const ToggleRow: React.FC<{
  label: string;
  desc?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  accentClass: string;
}> = ({ label, desc, checked, onChange, accentClass }) => (
  <div className="flex items-center justify-between gap-4 py-2.5">
    <div className="min-w-0">
      <p className="text-sm text-zinc-100 font-medium">{label}</p>
      {desc && <p className="text-xs text-zinc-400 mt-0.5">{desc}</p>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
        checked ? accentClass : 'bg-zinc-800 border border-white/10'
      }`}
    >
      <span
        className={`block w-5 h-5 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);

export const SettingsView: React.FC<SettingsViewProps> = ({
  mode,
  prefs,
  tracks,
  user,
  driveConnected,
  termuxConnected,
  sleepRemainingSec,
  canInstallPwa,
  pwaInstalled,
  onUpdateSettings,
  onSetSleepTimer,
  onEditTaste,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncDriveMedia,
  onSavePrefsToDrive,
  onLoadPrefsFromDrive,
  onExportJson,
  onImportJson,
  onExportCsv,
  onOpenSpaceSaver,
  onRescanLibrary,
  onInstallPwa,
  onOpenFeedback,
  onOpenHostDashboard,
  onPickZeroCasaDrive,
}) => {
  const s = prefs.settings;
  const isVideo = mode === 'video';
  const accentBg = isVideo
    ? s.lightMode
      ? 'bg-[#8A4A63]'
      : 'bg-[#6E354B]'
    : s.lightMode
    ? 'bg-[#A8384F]'
    : 'bg-[#7B1E30]';
  const accentBgHover = isVideo
    ? s.lightMode
      ? 'hover:bg-[#9D5A74]'
      : 'hover:bg-[#82415A]'
    : s.lightMode
    ? 'hover:bg-[#B5435A]'
    : 'hover:bg-[#93263B]';
  const accentText = isVideo
    ? s.lightMode
      ? 'text-[#8A4A63]'
      : 'text-[#B86B89]'
    : s.lightMode
    ? 'text-[#A8384F]'
    : 'text-[#C2465C]';
  const accentBorder = isVideo
    ? 'border-[#B86B89]/50'
    : s.lightMode
    ? 'border-[#BE4B63]/55'
    : 'border-[#C2465C]/50';
  const sectionHeadingColor = isVideo
    ? s.lightMode
      ? 'text-[#8A4A63]'
      : 'text-[#B86B89]'
    : s.lightMode
    ? 'text-[#A8384F]'
    : 'text-[#C2465C]';

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const [confirmDriveWrite, setConfirmDriveWrite] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [customSleepInput, setCustomSleepInput] = useState<string>(
    String(s.sleepTimerMinutes || 25)
  );
  const [pinnedPickerOpen, setPinnedPickerOpen] = useState(false);
  const [cropDraft, setCropDraft] = useState<{
    field: 'avatarUrl' | 'bannerUrl';
    shape: CropShape;
    title: string;
    src: string;
  } | null>(null);

  const pinnedTrack = s.pinnedTrackKey
    ? tracks.find((t) => t.key === s.pinnedTrackKey) || null
    : null;

  const handleImageFile = (file: File, field: 'avatarUrl' | 'bannerUrl') => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropDraft({
          field,
          shape: field === 'avatarUrl' ? 'circle' : 'banner',
          title: field === 'avatarUrl' ? 'Crop Profile Photo' : 'Crop Banner Wallpaper',
          src: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const runAsync = async (id: string, fn: () => Promise<void>) => {
    setBusyAction(id);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  const applyCustomSleepMinutes = () => {
    const parsed = Math.max(1, Math.min(240, Math.round(Number(customSleepInput) || 20)));
    setCustomSleepInput(String(parsed));
    onUpdateSettings({ sleepTimerMinutes: parsed, sleepTimerEnabled: true });
    onSetSleepTimer(parsed);
  };

  const isHost = isHostEmail(user?.email);

  return (
    <div className="space-y-6 pb-10 max-w-3xl mx-auto" data-testid="settings-view" data-mode={mode}>
      <header className="pt-1 flex items-center justify-between gap-3">
        <div>
          <h1 className="zoned-heading text-2xl sm:text-3xl text-white">
            {isVideo ? 'Video Settings' : 'Music Settings'}
          </h1>
          <p className="text-xs text-zinc-400">
            Zoned {APP_VERSION} • Matte {isVideo ? 'Video' : 'Music'} Environment
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1.5 rounded-xl bg-[#16161B] border border-white/[0.08] font-mono-num text-[11px] text-zinc-200">
            AI Credits: <strong className={accentText}>{prefs.ai_credits ?? 25}</strong>
          </span>
          <button
            type="button"
            onClick={onOpenFeedback}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl ${accentBg} ${accentBgHover} text-xs font-medium text-white z-accent-btn`}
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>Beta Feedback</span>
          </button>
        </div>
      </header>

      {/* Appearance & Personalization (Shared) */}
      <section className="rounded-3xl bg-[#111115] border border-[rgba(255,255,255,0.07)] p-5 space-y-4">
        <div className="border-b border-[rgba(255,255,255,0.06)] pb-3">
          <h2 className={`zoned-heading text-xl font-semibold ${sectionHeadingColor}`}>
            Appearance &amp; Personalization
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-2xl bg-[#16161B] border border-[rgba(255,255,255,0.06)] flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-white">Profile Photo</p>
              <p className="text-xs text-zinc-400">Shown in Home header</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-[#202028] text-xs text-zinc-200 hover:text-white"
              >
                Upload
              </button>
              {s.avatarUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ avatarUrl: '' })}
                  className="px-2.5 py-1.5 rounded-xl bg-[#1A1A20] text-xs text-zinc-400 hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImageFile(f, 'avatarUrl');
                e.target.value = '';
              }}
            />
          </div>

          <div className="p-3.5 rounded-2xl bg-[#16161B] border border-[rgba(255,255,255,0.06)] flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-white">Banner Wallpaper</p>
              <p className="text-xs text-zinc-400">Editorial header backdrop</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => bannerInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-[#202028] text-xs text-zinc-200 hover:text-white"
              >
                Upload
              </button>
              {s.bannerUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ bannerUrl: '' })}
                  className="px-2.5 py-1.5 rounded-xl bg-[#1A1A20] text-xs text-zinc-400 hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
            <input
              ref={bannerInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImageFile(f, 'bannerUrl');
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {!isVideo && (
          <div className="space-y-1.5">
            <span className="text-xs text-zinc-300 font-medium block">Pinned Home Song</span>
            <div className="p-2.5 rounded-2xl bg-[#16161B] border border-[rgba(255,255,255,0.08)] flex items-center justify-between gap-3">
              <button
                type="button"
                data-testid="settings-pinned-song-btn"
                onClick={() => setPinnedPickerOpen(true)}
                className="flex items-center gap-3 min-w-0 flex-1 text-left"
              >
                {pinnedTrack ? (
                  <>
                    <img
                      src={pinnedTrack.cover}
                      alt={pinnedTrack.title}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-lg object-cover shrink-0 border border-white/10"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">{pinnedTrack.title}</p>
                      <p className="text-xs text-zinc-400 truncate">
                        {pinnedTrack.artist} • {pinnedTrack.folder}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-10 h-10 rounded-lg bg-[#202028] flex items-center justify-center shrink-0 text-zinc-400">
                      <Pin className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-zinc-200">No pinned song selected</p>
                      <p className="text-xs text-zinc-400">
                        Search your library to pin a signature song
                      </p>
                    </div>
                  </>
                )}
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setPinnedPickerOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-[#202028] text-xs font-medium text-zinc-200 hover:text-white"
                >
                  {pinnedTrack ? 'Change' : 'Choose'}
                </button>
                {pinnedTrack && (
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ pinnedTrackKey: '' })}
                    aria-label="Clear pinned song"
                    className="p-1.5 rounded-xl bg-[#1A1A20] text-zinc-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="divide-y divide-[rgba(255,255,255,0.05)]">
          <ToggleRow
            label="Light Mode"
            desc="Warm alabaster-rose canvas (#F3EEF0) with rose-crimson accents"
            checked={s.lightMode}
            onChange={(v) => onUpdateSettings({ lightMode: v })}
            accentClass={accentBg}
          />
          <ToggleRow
            label={s.lightMode ? 'Pure White' : 'True AMOLED Black'}
            desc={
              s.lightMode
                ? 'Pure #FFFFFF matte canvas for bright screens'
                : 'Pure #000000 matte background for OLED screens'
            }
            checked={s.amoled}
            onChange={(v) => onUpdateSettings({ amoled: v })}
            accentClass={accentBg}
          />
          <ToggleRow
            label={s.lightMode ? 'Soft Blush Ambient' : 'Soft Burgundy Ambient'}
            desc={
              s.lightMode
                ? 'Subtle top-left blush radial glow layered cleanly over your light canvas'
                : 'Subtle top-left burgundy radial glow layered cleanly over Dark or AMOLED'
            }
            checked={s.burgundyWash}
            onChange={(v) => onUpdateSettings({ burgundyWash: v })}
            accentClass={accentBg}
          />
          <ToggleRow
            label="Dynamic App Background"
            desc="Shifts top-left ambient glow to match the currently playing song"
            checked={Boolean(s.dynamicBg)}
            onChange={(v) =>
              onUpdateSettings({
                dynamicBg: v,
                ...(v ? { pinnedBg: false, appBgMode: 'dynamic' } : { appBgMode: s.pinnedBg ? 'pinned' : 'wash' }),
              })
            }
            accentClass={accentBg}
          />
          {!isVideo && (
            <ToggleRow
              label="Pinned Song Background"
              desc={
                pinnedTrack
                  ? `Locks top-left ambient glow to "${pinnedTrack.title}"`
                  : 'Locks top-left ambient glow to your Pinned Home Song'
              }
              checked={Boolean(s.pinnedBg)}
              onChange={(v) =>
                onUpdateSettings({
                  pinnedBg: v,
                  ...(v ? { dynamicBg: false, appBgMode: 'pinned' } : { appBgMode: s.dynamicBg ? 'dynamic' : 'wash' }),
                })
              }
              accentClass={accentBg}
            />
          )}
          <ToggleRow
            label="Animated Blurred Background"
            desc="Gentle low-contrast ambient mesh in Now Playing and Lyrics"
            checked={s.meshBg}
            onChange={(v) => onUpdateSettings({ meshBg: v })}
            accentClass={accentBg}
          />
          {!isVideo && (
            <ToggleRow
              label="Dynamic Mini-Player"
              desc="Tints the bottom mini-player subtly with the current song color"
              checked={s.dynMini}
              onChange={(v) => onUpdateSettings({ dynMini: v })}
              accentClass={accentBg}
            />
          )}
        </div>
      </section>

      {/* MUSIC-ONLY: Playback, Lyrics & Queue Controls */}
      {!isVideo && (
        <section className="rounded-3xl bg-[#111115] border border-[rgba(255,255,255,0.07)] p-5 space-y-4">
          <div className="border-b border-[rgba(255,255,255,0.06)] pb-3">
            <h2 className={`zoned-heading text-xl font-semibold ${sectionHeadingColor}`}>
              Playback &amp; Controls
            </h2>
          </div>

          <div className="divide-y divide-[rgba(255,255,255,0.05)]">
            <ToggleRow
              label="Smooth Crossfade"
              desc="Seamless transition between tracks during continuous playback"
              checked={s.crossfadeEnabled}
              onChange={(v) => onUpdateSettings({ crossfadeEnabled: v, crossfadeSec: v ? 2 : 0 })}
              accentClass={accentBg}
            />
            <ToggleRow
              label="Smart Sleep Timer"
              desc={
                sleepRemainingSec !== null
                  ? `Active (${Math.ceil(sleepRemainingSec / 60)}m left) — gradual 15s fade-out`
                  : 'Fade out playback smoothly after your chosen custom duration'
              }
              checked={s.sleepTimerEnabled || sleepRemainingSec !== null}
              onChange={(v) => {
                const mins = Math.max(1, Math.min(240, s.sleepTimerMinutes || Number(customSleepInput) || 25));
                onUpdateSettings({ sleepTimerEnabled: v, sleepTimerMinutes: mins });
                onSetSleepTimer(v ? mins : null);
              }}
              accentClass={accentBg}
            />
            <div className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs text-zinc-200 font-medium block">Sleep Timer Duration</span>
                <span className="text-[11px] text-zinc-500">Pick a preset or enter 1–240 minutes</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[15, 25, 45, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => {
                      setCustomSleepInput(String(mins));
                      onUpdateSettings({ sleepTimerMinutes: mins });
                      if (s.sleepTimerEnabled || sleepRemainingSec !== null) {
                        onSetSleepTimer(mins);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg font-mono-num text-[11px] font-medium border ${
                      s.sleepTimerMinutes === mins
                        ? `${accentBg} ${accentBorder} text-white z-accent-btn`
                        : 'bg-[#16161B] border-white/[0.07] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
                <div className="inline-flex items-center gap-1 pl-1">
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={customSleepInput}
                    onChange={(e) => setCustomSleepInput(e.target.value)}
                    aria-label="Custom sleep timer minutes"
                    className="w-16 px-2 py-1 rounded-lg bg-[#16161B] border border-white/[0.1] font-mono-num text-xs text-zinc-100 outline-none focus:border-[#C2465C]"
                  />
                  <button
                    type="button"
                    onClick={applyCustomSleepMinutes}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${accentBg} text-white z-accent-btn`}
                  >
                    Set
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-[#16161B] border border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-zinc-200">Playback Speed Tiers</p>
              <p className="text-[11px] text-zinc-400">
                Free: 0.5x – 2.0x in Party Sheet • Pro: 0.25x, 2.5x &amp; 3.0x extended speeds
              </p>
            </div>
            <span className="font-mono-num text-[10px] uppercase tracking-wider px-2 py-1 rounded-md bg-[#7B1E30]/25 text-[#F4D3DA] border border-[#C2465C]/40">
              0.25x – 3.0x
            </span>
          </div>

          {/* Mode Switch Slide Speed */}
          <div className="space-y-2 pt-1">
            <p className="text-xs text-zinc-200 font-medium">Mode Switch Slide Speed</p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['snappy', 'Snappy'],
                  ['normal', 'Normal'],
                  ['cinematic', 'Cinematic'],
                ] as [ModeSwitchSpeed, string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onUpdateSettings({ modeSwitchSpeed: val })}
                  className={`py-2 rounded-xl text-xs font-medium border ${
                    s.modeSwitchSpeed === val
                      ? `${accentBg} ${accentBorder} text-white z-accent-btn`
                      : 'bg-[#16161B] border-[rgba(255,255,255,0.07)] text-zinc-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Queue Tap Behavior */}
          <div className="space-y-2 pt-1">
            <p className="text-xs text-zinc-200 font-medium">Queue Tap Behavior</p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['replace', 'Replace Queue'],
                  ['merge', 'Play Next (Merge)'],
                ] as ['replace' | 'merge', string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onUpdateSettings({ queueTapBehavior: val })}
                  className={`py-2 rounded-xl text-xs font-medium border ${
                    s.queueTapBehavior === val
                      ? `${accentBg} ${accentBorder} text-white z-accent-btn`
                      : 'bg-[#16161B] border-[rgba(255,255,255,0.07)] text-zinc-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Global Lyrics Lead-Time */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-200 font-medium">Global Lyrics Lead-Time</span>
              <span className={accentText}>
                {s.lyricsOffset >= 0 ? `+${s.lyricsOffset.toFixed(2)}s` : `${s.lyricsOffset.toFixed(2)}s`}
              </span>
            </div>
            <input
              type="range"
              min={-0.5}
              max={0.5}
              step={0.05}
              value={s.lyricsOffset}
              onChange={(e) => onUpdateSettings({ lyricsOffset: Number(e.target.value) })}
              aria-label="Global Lyrics Lead-Time"
              className="w-full accent-[#C2465C]"
            />
          </div>

          <div className="divide-y divide-[rgba(255,255,255,0.05)]">
            <ToggleRow
              label="Swipe to Skip"
              desc="Swipe artwork horizontally in Now Playing to switch tracks"
              checked={s.swipeToSkip}
              onChange={(v) => onUpdateSettings({ swipeToSkip: v })}
              accentClass={accentBg}
            />
            <ToggleRow
              label="Remember Last Track"
              desc="Resume your last played song automatically on reload"
              checked={s.rememberLastTrack}
              onChange={(v) => onUpdateSettings({ rememberLastTrack: v })}
              accentClass={accentBg}
            />
            <ToggleRow
              label="Auto-Find Lyrics Online"
              desc="Query LRCLIB automatically when local .lrc lyrics are absent"
              checked={s.autoFindLyrics}
              onChange={(v) => onUpdateSettings({ autoFindLyrics: v })}
              accentClass={accentBg}
            />
            <ToggleRow
              label="AI Wi-Fi Auto-Sync"
              desc="Restrict background AI lyrics word-sync and romanization to Wi-Fi connections"
              checked={s.aiWifiAutoSync}
              onChange={(v) => onUpdateSettings({ aiWifiAutoSync: v })}
              accentClass={accentBg}
            />
            <ToggleRow
              label="Automatic Recommendation Injector"
              desc="Occasionally slip a 30s Apple iTunes preview between library tracks"
              checked={s.recommendationInjector}
              onChange={(v) => onUpdateSettings({ recommendationInjector: v })}
              accentClass={accentBg}
            />
          </div>
        </section>
      )}

      {/* MUSIC-ONLY: Kinetic Lyrics & Pop-Out Lyrics (PiP) */}
      {!isVideo && (
        <section
          data-testid="settings-kinetic-lyrics-section"
          className="rounded-3xl bg-[#111115] border border-[rgba(255,255,255,0.07)] p-5 space-y-4"
        >
          <div className="border-b border-[rgba(255,255,255,0.06)] pb-3">
            <h2 className={`zoned-heading text-xl font-semibold ${sectionHeadingColor}`}>
              Kinetic Lyrics &amp; Pop-Out (PiP)
            </h2>
          </div>

          <div className="divide-y divide-[rgba(255,255,255,0.05)]">
            <ToggleRow
              label="Player & Flow Kinetic Lyrics"
              desc="4-tier mixed poster typography & pop-up word pacing in Now Playing and Flow (OFF = clean static multi-line stack)"
              checked={s.lyricsStyle === 'wordpop'}
              onChange={(v) => onUpdateSettings({ lyricsStyle: v ? 'wordpop' : 'fullline' })}
              accentClass={accentBg}
            />
            <ToggleRow
              label="Pop-Out Lyrics (PiP) Animation"
              desc="Independent kinetic word animation inside the floating Pop-Out Lyrics window"
              checked={s.kineticPip}
              onChange={(v) => onUpdateSettings({ kineticPip: v })}
              accentClass={accentBg}
            />
            <ToggleRow
              label="Show Song Title in PiP"
              desc="Display current track title at the top of the floating PiP window"
              checked={s.pipShowTitle}
              onChange={(v) => onUpdateSettings({ pipShowTitle: v })}
              accentClass={accentBg}
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs text-zinc-200 font-medium">PiP Animation Style</p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['jump', 'Jump & Fall'],
                  ['bounce', 'Elastic Bounce'],
                  ['spotlight', 'Karaoke Spotlight'],
                ] as [PipAnimationStyle, string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onUpdateSettings({ pipAnimation: val })}
                  className={`py-2 px-2 rounded-xl text-xs font-medium border ${
                    s.pipAnimation === val
                      ? `${accentBg} ${accentBorder} text-white z-accent-btn`
                      : 'bg-[#16161B] border-[rgba(255,255,255,0.07)] text-zinc-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs text-zinc-200 font-medium">PiP Size &amp; Shape Presets</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  ['compact', 'Compact'],
                  ['card', 'Card'],
                  ['square', 'Square'],
                  ['vertical', 'Vertical'],
                ] as [PipPreset, string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onUpdateSettings({ pipPreset: val })}
                  className={`py-2 rounded-xl text-xs font-medium border ${
                    s.pipPreset === val
                      ? `${accentBg} ${accentBorder} text-white z-accent-btn`
                      : 'bg-[#16161B] border-[rgba(255,255,255,0.07)] text-zinc-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* VIDEO-ONLY: Video Playback, Subtitles & Vault Lock */}
      {isVideo && (
        <section className="rounded-3xl bg-[#111115] border border-[rgba(255,255,255,0.07)] p-5 space-y-4">
          <div className="border-b border-[rgba(255,255,255,0.06)] pb-3">
            <h2 className={`zoned-heading text-xl font-semibold ${sectionHeadingColor}`}>
              Video Playback &amp; Vault
            </h2>
          </div>

          <div className="space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs text-zinc-200 font-medium">Default Playback Speed</p>
                <span className="text-[10px] font-mono-num text-zinc-400">
                  Free: 0.5x–2.0x • Pro: 0.25x, 2.5x, 3.0x
                </span>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                {[
                  { spd: 0.25, pro: true },
                  { spd: 0.5, pro: false },
                  { spd: 0.75, pro: false },
                  { spd: 1, pro: false },
                  { spd: 1.25, pro: false },
                  { spd: 1.5, pro: false },
                  { spd: 2, pro: false },
                  { spd: 2.5, pro: true },
                  { spd: 3, pro: true },
                ].map(({ spd, pro }) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => onUpdateSettings({ videoDefaultSpeed: spd })}
                    className={`py-2 rounded-xl font-mono-num text-[11px] font-medium border flex flex-col items-center justify-center ${
                      (s.videoDefaultSpeed || 1) === spd
                        ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                        : 'bg-[#16161B] border-[rgba(255,255,255,0.07)] text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span>{spd}x</span>
                    {pro && <span className="text-[8px] tracking-wider opacity-75">PRO</span>}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="space-y-2">
                <p className="text-xs text-zinc-200 font-medium">Double-Tap Seek Step</p>
                <div className="grid grid-cols-3 gap-2">
                  {([5, 10, 15] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => onUpdateSettings({ videoDoubleTapSeek: sec })}
                      className={`py-2 rounded-xl font-mono-num text-xs font-medium border ${
                        (s.videoDoubleTapSeek || 10) === sec
                          ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                          : 'bg-[#16161B] border-[rgba(255,255,255,0.07)] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs text-zinc-200 font-medium">Mode Switch Slide Speed</p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['snappy', 'Snappy'],
                      ['normal', 'Normal'],
                      ['cinematic', 'Cinematic'],
                    ] as [ModeSwitchSpeed, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdateSettings({ modeSwitchSpeed: val })}
                      className={`py-2 rounded-xl text-xs font-medium border ${
                        s.modeSwitchSpeed === val
                          ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                          : 'bg-[#16161B] border-[rgba(255,255,255,0.07)] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs text-zinc-200 font-medium">Subtitle Text Size</p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['small', 'Small'],
                  ['medium', 'Medium'],
                  ['large', 'Large'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onUpdateSettings({ videoSubtitleSize: val })}
                  className={`py-2 rounded-xl text-xs font-medium border ${
                    (s.videoSubtitleSize || 'medium') === val
                      ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                      : 'bg-[#16161B] border-[rgba(255,255,255,0.07)] text-zinc-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-[rgba(255,255,255,0.05)]">
            <ToggleRow
              label="Subtitle Matte Backdrop"
              desc="Render a high-contrast dark box behind active subtitles"
              checked={s.videoSubtitleBackdrop !== false}
              onChange={(v) => onUpdateSettings({ videoSubtitleBackdrop: v })}
              accentClass="bg-[#6E354B]"
            />
            <ToggleRow
              label="Auto-Resume Videos"
              desc="Continue movies and episodes from your last watched timestamp"
              checked={s.videoAutoResume !== false}
              onChange={(v) => onUpdateSettings({ videoAutoResume: v })}
              accentClass="bg-[#6E354B]"
            />
            <ToggleRow
              label="Personal Video Vault Lock"
              desc="Require confirmation before revealing clips inside Video Library"
              checked={Boolean(s.videoVaultLock)}
              onChange={(v) => onUpdateSettings({ videoVaultLock: v })}
              accentClass="bg-[#6E354B]"
            />
          </div>
        </section>
      )}

      {/* Personal Taste (Strictly Split by Active Mode) */}
      <section className="rounded-3xl bg-[#111115] border border-[rgba(255,255,255,0.07)] p-5 space-y-4">
        <div className="border-b border-[rgba(255,255,255,0.06)] pb-3">
          <h2 className={`zoned-heading text-xl font-semibold ${sectionHeadingColor}`}>
            Personal Taste
          </h2>
        </div>

        {!isVideo ? (
          <div className="p-4 rounded-2xl bg-[#16161B] border border-[rgba(255,255,255,0.06)] space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">Audio Taste</h3>
                <p className="text-[11px] text-zinc-400">
                  Languages, genres, and favorite artists shaping Discover &amp; Flow
                </p>
              </div>
              <button
                type="button"
                onClick={() => onEditTaste('music')}
                className="px-3.5 py-1.5 rounded-lg bg-[#22222B] text-xs font-medium text-zinc-200 hover:text-white"
              >
                Edit
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {prefs.personal_taste.music.length > 0 ? (
                prefs.personal_taste.music.map((t) => (
                  <span
                    key={t}
                    className="px-2.5 py-1 rounded-lg bg-[#1F1F26] text-xs text-zinc-200"
                  >
                    {t}
                  </span>
                ))
              ) : (
                <span className="text-xs text-zinc-500">Not customized yet</span>
              )}
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-[#16161B] border border-[rgba(255,255,255,0.06)] space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">Video Taste</h3>
                <p className="text-[11px] text-zinc-400">
                  Languages, genres, actors/directors, and movies/series shaping Flip Deck
                </p>
              </div>
              <button
                type="button"
                onClick={() => onEditTaste('video')}
                className="px-3.5 py-1.5 rounded-lg bg-[#22222B] text-xs font-medium text-zinc-200 hover:text-white"
              >
                Edit
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {prefs.personal_taste.video.length > 0 ? (
                prefs.personal_taste.video.map((t) => (
                  <span
                    key={t}
                    className="px-2.5 py-1 rounded-lg bg-[#1F1F26] text-xs text-zinc-200"
                  >
                    {t}
                  </span>
                ))
              ) : (
                <span className="text-xs text-zinc-500">Not customized yet</span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Safety, Data & Library (Shared) */}
      <section className="rounded-3xl bg-[#111115] border border-[rgba(255,255,255,0.07)] p-5 space-y-4">
        <div className="border-b border-[rgba(255,255,255,0.06)] pb-3">
          <h2 className={`zoned-heading text-xl font-semibold ${sectionHeadingColor}`}>
            Safety, Data &amp; Library
          </h2>
        </div>

        {/* Google Sign-In + Bring-Your-Own-Drive */}
        <div className="p-4 rounded-2xl bg-[#16161B] border border-[rgba(255,255,255,0.07)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account'}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover border border-white/10"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-[#22222A] flex items-center justify-center">
                  <Cloud className="w-5 h-5 text-zinc-400" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {user ? user.displayName || user.email : 'Google Drive (BYOD)'}
                </p>
                <p className="text-xs text-zinc-400 truncate">
                  {user
                    ? driveConnected
                      ? `Connected • ${user.email}`
                      : 'Signed in — reconnect to authorize Zoned_Cloud Drive stream'
                    : 'Stream personal audio/video from your own Zoned_Cloud folder'}
                </p>
              </div>
            </div>

            {user ? (
              <button
                type="button"
                onClick={() => runAsync('signout', onGoogleSignOut)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#22222A] text-xs text-zinc-200 hover:text-white"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => runAsync('signin', onGoogleSignIn)}
                disabled={busyAction === 'signin'}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white text-zinc-900 text-xs font-semibold hover:bg-zinc-200"
              >
                <GoogleGIcon size={15} />
                <span>{busyAction === 'signin' ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            )}
          </div>

          {user && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => runAsync('syncMedia', onSyncDriveMedia)}
                disabled={busyAction === 'syncMedia'}
                className={`px-3 py-1.5 rounded-xl ${accentBg} text-xs font-medium text-white z-accent-btn`}
              >
                {busyAction === 'syncMedia' ? 'Syncing Zoned_Cloud...' : 'Load Zoned_Cloud Media'}
              </button>

              {onPickZeroCasaDrive && (
                <button
                  type="button"
                  onClick={() => runAsync('zeroCasa', onPickZeroCasaDrive)}
                  disabled={busyAction === 'zeroCasa'}
                  className="px-3 py-1.5 rounded-xl bg-[#22222B] text-xs text-zinc-200 hover:text-white"
                >
                  {busyAction === 'zeroCasa' ? 'Scanning...' : 'Pick Drive Files (Zero-CASA)'}
                </button>
              )}

              {!confirmDriveWrite ? (
                <button
                  type="button"
                  onClick={() => setConfirmDriveWrite(true)}
                  className="px-3 py-1.5 rounded-xl bg-[#22222B] text-xs text-zinc-200 hover:text-white"
                >
                  Save zoned_prefs.json to Drive
                </button>
              ) : (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#1F171A] border border-[#C2465C]/40 text-xs">
                  <span className="text-zinc-200">Overwrite Drive prefs?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDriveWrite(false);
                      runAsync('saveDrive', onSavePrefsToDrive);
                    }}
                    className="px-2 py-0.5 rounded-md bg-[#7B1E30] text-white font-medium"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDriveWrite(false)}
                    className="px-2 py-0.5 rounded-md bg-[#26262F] text-zinc-300"
                  >
                    Cancel
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => runAsync('loadDrive', onLoadPrefsFromDrive)}
                className="px-3 py-1.5 rounded-xl bg-[#22222B] text-xs text-zinc-200 hover:text-white"
              >
                Restore from Drive
              </button>
            </div>
          )}
        </div>

        {/* Hybrid Adapter Mode */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-200 font-medium">Data Source Mode</span>
            <span className="text-zinc-400">
              {termuxConnected ? 'Termux Bridge Active' : 'Web Beta Active'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['auto', 'Auto Detect'],
                ['web', 'Web Beta'],
                ['termux', 'Termux Bridge'],
              ] as [ZonedSettings['dataSourceMode'], string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => onUpdateSettings({ dataSourceMode: val })}
                className={`py-2 rounded-xl text-xs font-medium border ${
                  s.dataSourceMode === val
                    ? `${accentBg} ${accentBorder} text-white z-accent-btn`
                    : 'bg-[#16161B] border-[rgba(255,255,255,0.07)] text-zinc-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            type="url"
            value={s.termuxUrl}
            onChange={(e) => onUpdateSettings({ termuxUrl: e.target.value })}
            placeholder="http://localhost:8550"
            aria-label="Termux Bridge URL"
            className="w-full px-3 py-2 rounded-xl bg-[#16161B] border border-[rgba(255,255,255,0.07)] text-xs text-zinc-200"
          />
        </div>

        {/* Toggles */}
        <div className="divide-y divide-[rgba(255,255,255,0.05)]">
          <ToggleRow
            label="Confirm Before Exit"
            desc={`Prompt before leaving Zoned while ${isVideo ? 'video' : 'music'} is playing`}
            checked={s.confirmExit}
            onChange={(v) => onUpdateSettings({ confirmExit: v })}
            accentClass={accentBg}
          />
          <ToggleRow
            label="Dismissible Bug Log Pill"
            desc="Show an unobtrusive floating diagnostics pill for beta testing"
            checked={s.showBugPill}
            onChange={(v) => onUpdateSettings({ showBugPill: v })}
            accentClass={accentBg}
          />
        </div>

        {/* Data & Library Action Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onExportJson}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#17171D] border border-[rgba(255,255,255,0.07)] text-xs text-zinc-200 hover:text-white"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Backup JSON</span>
          </button>

          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#17171D] border border-[rgba(255,255,255,0.07)] text-xs text-zinc-200 hover:text-white"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Restore JSON</span>
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportJson(f);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={onExportCsv}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#17171D] border border-[rgba(255,255,255,0.07)] text-xs text-zinc-200 hover:text-white"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={onOpenSpaceSaver}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#17171D] border border-[rgba(255,255,255,0.07)] text-xs text-zinc-200 hover:text-white"
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>Space Saver</span>
          </button>

          <button
            type="button"
            onClick={onRescanLibrary}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#17171D] border border-[rgba(255,255,255,0.07)] text-xs text-zinc-200 hover:text-white"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Rescan Folders</span>
          </button>

          <button
            type="button"
            onClick={onInstallPwa}
            className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#17171D] border border-[rgba(255,255,255,0.07)] text-xs text-zinc-200 hover:text-white"
          >
            {pwaInstalled ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>PWA Installed</span>
              </>
            ) : (
              <>
                <Smartphone className="w-3.5 h-3.5" />
                <span>{canInstallPwa ? 'Install Zoned App' : 'Install PWA Guide'}</span>
              </>
            )}
          </button>
        </div>

        {/* Send Beta Feedback & Conditional Host Dashboard */}
        <div className="pt-2 flex flex-wrap items-center gap-2.5 border-t border-[rgba(255,255,255,0.06)]">
          <button
            type="button"
            onClick={onOpenFeedback}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl ${accentBg} ${accentBgHover} text-xs font-medium text-white z-accent-btn`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Send Beta Feedback (Bug / Suggestion)</span>
          </button>

          {isHost && (
            <button
              type="button"
              onClick={onOpenHostDashboard}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1C1720] border border-[#B86B89]/40 text-xs font-semibold text-[#F1D4DF] hover:bg-[#271F2C]"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Host Dashboard</span>
            </button>
          )}
        </div>
      </section>

      <PinnedSongPickerModal
        open={pinnedPickerOpen}
        tracks={tracks}
        pinnedTrackKey={s.pinnedTrackKey}
        lightMode={s.lightMode}
        onSelect={(trackKey) => onUpdateSettings({ pinnedTrackKey: trackKey })}
        onClose={() => setPinnedPickerOpen(false)}
      />

      <ImageCropperModal
        open={Boolean(cropDraft)}
        imageSrc={cropDraft?.src || null}
        shape={cropDraft?.shape || 'circle'}
        title={cropDraft?.title}
        lightMode={s.lightMode}
        onCancel={() => setCropDraft(null)}
        onApply={(dataUrl) => {
          if (cropDraft) {
            onUpdateSettings({ [cropDraft.field]: dataUrl });
          }
          setCropDraft(null);
        }}
      />
    </div>
  );
};
