import React, { useState } from 'react';
import { Flame, Gauge, Moon, Sliders, X } from 'lucide-react';
import { EQ_FREQUENCIES, EQ_PRESETS } from '../utils/audioEngine';

interface PartySheetProps {
  open: boolean;
  initialTab?: 'party' | 'eq' | 'speed' | 'sleep';
  partyBoost: boolean;
  eqBands: number[];
  bassBoost: number;
  playbackSpeed: number;
  slowedReverb: boolean;
  sleepLabel?: string;
  onClose: () => void;
  onTogglePartyBoost: () => void;
  onStartAutoPartyMix: () => void;
  onChangeEqBand: (idx: number, db: number) => void;
  onApplyEqPreset: (preset: string) => void;
  onChangeBass: (db: number) => void;
  onChangeSpeed: (speed: number) => void;
  onToggleSlowedReverb: () => void;
  onSetSleepMinutes: (mins: number) => void;
  onSetSleepEndOfTrack: () => void;
  onSetSleepEndOfQueue: () => void;
  onClearSleep: () => void;
}

export const PartySheet: React.FC<PartySheetProps> = ({
  open,
  initialTab = 'party',
  partyBoost,
  eqBands,
  bassBoost,
  playbackSpeed,
  slowedReverb,
  sleepLabel,
  onClose,
  onTogglePartyBoost,
  onStartAutoPartyMix,
  onChangeEqBand,
  onApplyEqPreset,
  onChangeBass,
  onChangeSpeed,
  onToggleSlowedReverb,
  onSetSleepMinutes,
  onSetSleepEndOfTrack,
  onSetSleepEndOfQueue,
  onClearSleep,
}) => {
  const [tab, setTab] = useState<'party' | 'eq' | 'speed' | 'sleep'>(initialTab);
  const [customSleepMins, setCustomSleepMins] = useState('20');

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[82] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Audio Engine, Party Mode & Sleep Timer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#111114] border border-white/[0.09] p-5 space-y-5 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="font-zoned-heading text-2xl text-zinc-100">Audio Engine</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Audio Engine"
            className="w-9 h-9 rounded-full bg-white/[0.06] text-zinc-300 flex items-center justify-center"
          >
            <X size={16} />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl bg-[#09090B] border border-white/[0.06]">
          {(
            [
              ['party', 'Party', Flame],
              ['eq', 'EQ', Sliders],
              ['speed', 'Speed', Gauge],
              ['sleep', 'Sleep', Moon],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-h-[38px] rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                tab === id ? 'bg-[#7B1E30] text-white z-accent-btn' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* PARTY TAB */}
        {tab === 'party' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#181215] border border-[#C2465C]/30 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-white">200% Boost + Safe Limiter</div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Amplifies loudness via Web Audio GainNode protected by a brickwall DynamicsCompressor.
                </p>
              </div>
              <button
                type="button"
                onClick={onTogglePartyBoost}
                aria-pressed={partyBoost}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold shrink-0 ${
                  partyBoost ? 'bg-[#7B1E30] text-white z-accent-btn' : 'bg-white/[0.08] text-zinc-300'
                }`}
              >
                {partyBoost ? 'ACTIVE' : 'OFF'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onStartAutoPartyMix();
                onClose();
              }}
              className="w-full min-h-[46px] rounded-2xl bg-[#7B1E30] hover:bg-[#912439] text-white z-accent-btn text-sm font-semibold"
            >
              Launch Auto Party Mix
            </button>
          </div>
        )}

        {/* EQ TAB */}
        {tab === 'eq' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {Object.keys(EQ_PRESETS).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onApplyEqPreset(preset)}
                  className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-[#7B1E30]/50 border border-white/[0.08] text-xs font-medium text-zinc-200"
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-zinc-300">
                <span>Bass Boost</span>
                <span className="font-mono-num text-[#C2465C]">+{bassBoost} dB</span>
              </div>
              <input
                type="range"
                min={0}
                max={14}
                step={1}
                value={bassBoost}
                onChange={(e) => onChangeBass(Number(e.target.value))}
                className="w-full z-range"
              />
            </div>

            <div className="grid grid-cols-5 gap-2.5 pt-2">
              {EQ_FREQUENCIES.map((freq, idx) => (
                <div key={freq} className="p-2 rounded-xl bg-black/35 border border-white/[0.06] text-center space-y-1">
                  <div className="font-mono-num text-[10px] text-zinc-400">
                    {freq >= 1000 ? `${freq / 1000}k` : freq}
                  </div>
                  <input
                    type="range"
                    min={-10}
                    max={10}
                    step={1}
                    value={eqBands[idx] || 0}
                    onChange={(e) => onChangeEqBand(idx, Number(e.target.value))}
                    className="w-full z-range"
                  />
                  <div className="font-mono-num text-[10px] text-[#C2465C]">
                    {(eqBands[idx] || 0) >= 0 ? `+${eqBands[idx] || 0}` : eqBands[idx]}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SPEED & SLOWED+REVERB TAB (0.5x–2.0x Free; <0.5x & >2.0x Pro) */}
        {tab === 'speed' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-black/35 border border-white/[0.07] flex items-center justify-between">
              <div>
                <div className="text-sm font-medium text-zinc-100">Slowed + Reverb</div>
                <div className="text-xs text-zinc-400">0.85x pitch-shifted tempo with warm tail</div>
              </div>
              <button
                type="button"
                onClick={onToggleSlowedReverb}
                className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold ${
                  slowedReverb ? 'bg-[#7B1E30] text-white z-accent-btn' : 'bg-white/[0.07] text-zinc-300'
                }`}
              >
                {slowedReverb ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="flex justify-between text-xs text-zinc-300">
                <span>Playback Speed (0.5x–2.0x Free)</span>
                <span className="font-mono-num text-[#C2465C]">{playbackSpeed.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={Math.max(0.5, Math.min(2.0, playbackSpeed))}
                onChange={(e) => onChangeSpeed(Number(e.target.value))}
                className="w-full z-range"
              />
              <div className="flex flex-wrap gap-1.5">
                {[0.5, 0.75, 0.85, 1.0, 1.25, 1.5, 2.0].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onChangeSpeed(s)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono-num border ${
                      Math.abs(playbackSpeed - s) < 0.02
                        ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                        : 'bg-white/[0.05] border-white/[0.08] text-zinc-300'
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
              <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Extended Range (&lt;0.5x &amp; &gt;2.0x)</span>
                  <span className="font-mono-num text-[9px] uppercase px-1.5 py-0.5 rounded bg-[#7B1E30]/45 text-[#F4D3DA]">
                    PRO
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[0.25, 2.5, 3.0].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => onChangeSpeed(s)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono-num border flex items-center gap-1.5 ${
                        Math.abs(playbackSpeed - s) < 0.02
                          ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                          : 'bg-white/[0.04] border-white/[0.08] text-zinc-300'
                      }`}
                    >
                      <span>{s}x</span>
                      <span className="text-[9px] uppercase text-[#E37C8F]">PRO</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SMART SLEEP TIMER (Custom 1–240m + 15-second gradual fade-out) */}
        {tab === 'sleep' && (
          <div className="space-y-4">
            <div className="text-xs text-zinc-400">
              Smart Sleep Timer includes an automatic <strong className="text-zinc-200">15-second gradual fade-out</strong> before pausing.
              {sleepLabel && (
                <div className="mt-1 font-mono-num text-[#C2465C]">Active: {sleepLabel}</div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[5, 15, 30, 45, 60, 90].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    onSetSleepMinutes(m);
                    onClose();
                  }}
                  className="min-h-[42px] rounded-xl bg-white/[0.06] hover:bg-[#7B1E30]/60 border border-white/[0.08] text-xs font-medium text-zinc-100"
                >
                  {m} min
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const mins = Math.max(1, Math.min(240, Math.round(Number(customSleepMins) || 0)));
                if (mins >= 1) {
                  onSetSleepMinutes(mins);
                  onClose();
                }
              }}
              className="flex items-center gap-2"
            >
              <input
                type="number"
                min={1}
                max={240}
                value={customSleepMins}
                onChange={(e) => setCustomSleepMins(e.target.value)}
                placeholder="Custom mins (1–240)"
                className="flex-1 px-3 py-2 rounded-xl bg-[#18181D] border border-white/[0.09] text-xs font-mono-num text-zinc-100 outline-none focus:border-[#C2465C]"
              />
              <button
                type="submit"
                className="min-h-[38px] px-4 rounded-xl bg-[#7B1E30] hover:bg-[#912439] text-white z-accent-btn text-xs font-semibold"
              >
                Set Custom
              </button>
            </form>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onSetSleepEndOfTrack();
                  onClose();
                }}
                className="min-h-[42px] rounded-xl bg-white/[0.06] hover:bg-[#7B1E30]/60 border border-white/[0.08] text-xs font-medium text-zinc-100"
              >
                End of Track
              </button>
              <button
                type="button"
                onClick={() => {
                  onSetSleepEndOfQueue();
                  onClose();
                }}
                className="min-h-[42px] rounded-xl bg-white/[0.06] hover:bg-[#7B1E30]/60 border border-white/[0.08] text-xs font-medium text-zinc-100"
              >
                End of Queue
              </button>
            </div>

            {sleepLabel && (
              <button
                type="button"
                onClick={() => {
                  onClearSleep();
                  onClose();
                }}
                className="w-full min-h-[42px] rounded-xl bg-red-900/35 border border-red-500/30 text-red-300 text-xs font-semibold"
              >
                Turn Off Sleep Timer
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
