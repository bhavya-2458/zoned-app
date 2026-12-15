import React, { useMemo, useState } from 'react';
import { Check, Download, Share2, Sparkles, X } from 'lucide-react';
import type { LyricLine, Track } from '../types';
import { ZonedLogo } from './Icons';

interface ShareLyricStudioProps {
  open: boolean;
  track: Track | null;
  lyrics: LyricLine[];
  romanizedLines?: string[] | null;
  activeIdx: number;
  lightMode: boolean;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

const CARD_THEMES = [
  { id: 'burgundy', label: 'Burgundy', bg: '#1D0A10', border: 'rgba(194,70,92,0.34)', accent: '#E37C8F', ink: '#FFFFFF', muted: '#A19196' },
  { id: 'obsidian', label: 'Obsidian', bg: '#0E090B', border: 'rgba(255,255,255,0.12)', accent: '#C2465C', ink: '#FFFFFF', muted: '#8E8E98' },
  { id: 'paper', label: 'Blush Paper', bg: '#F7EFF1', border: 'rgba(122,24,43,0.2)', accent: '#7A182B', ink: '#240A10', muted: '#66434C' },
] as const;

export const ShareLyricStudio: React.FC<ShareLyricStudioProps> = ({
  open,
  track,
  lyrics,
  romanizedLines,
  activeIdx,
  lightMode,
  onClose,
  onToast,
}) => {
  const defaultIdx = Math.max(0, Math.min(lyrics.length - 1, activeIdx >= 0 ? activeIdx : 0));
  const [selectedIndices, setSelectedIndices] = useState<number[]>(() =>
    lyrics.length > 0 ? [defaultIdx] : []
  );
  const [showContextLines, setShowContextLines] = useState(true);
  const [themeId, setThemeId] = useState<(typeof CARD_THEMES)[number]['id']>(
    lightMode ? 'paper' : 'burgundy'
  );
  const [exporting, setExporting] = useState(false);

  // Sync default selection whenever opened on a different line
  React.useEffect(() => {
    if (open && lyrics.length > 0) {
      const idx = Math.max(0, Math.min(lyrics.length - 1, activeIdx >= 0 ? activeIdx : 0));
      setSelectedIndices([idx]);
    }
  }, [open, activeIdx, lyrics.length]);

  const theme = useMemo(
    () => CARD_THEMES.find((t) => t.id === themeId) || CARD_THEMES[0],
    [themeId]
  );

  if (!open || !track) return null;

  const sortedSelected = [...selectedIndices].sort((a, b) => a - b);
  const firstSel = sortedSelected[0] ?? defaultIdx;
  const lastSel = sortedSelected[sortedSelected.length - 1] ?? defaultIdx;

  const prevContextIdx = showContextLines && firstSel > 0 ? firstSel - 1 : null;
  const nextContextIdx =
    showContextLines && lastSel < lyrics.length - 1 ? lastSel + 1 : null;

  const getLineText = (idx: number) => romanizedLines?.[idx] || lyrics[idx]?.text || '';

  const toggleLineSelection = (idx: number) => {
    setSelectedIndices((prev) => {
      if (prev.includes(idx)) {
        if (prev.length === 1) return prev; // keep at least 1 selected line
        return prev.filter((i) => i !== idx);
      }
      if (prev.length >= 5) {
        onToast?.('Select up to 5 lines on a Lyric Card.');
        return prev;
      }
      return [...prev, idx].sort((a, b) => a - b);
    });
  };

  const renderCardToBlob = async (): Promise<Blob | null> => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Flat matte canvas background
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle matte radial accent wash
    const grad = ctx.createRadialGradient(540, 140, 20, 540, 380, 740);
    grad.addColorStop(
      0,
      themeId === 'paper' ? 'rgba(123,30,48,0.12)' : 'rgba(123,30,48,0.28)'
    );
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Crisp matte frame border
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 3;
    ctx.strokeRect(56, 56, 968, 1238);

    // Cover + Track Header
    let textStartX = 112;
    try {
      const coverImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = track.cover;
      });
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(112, 112, 118, 118, 22);
      ctx.clip();
      ctx.drawImage(coverImg, 112, 112, 118, 118);
      ctx.restore();
      textStartX = 256;
    } catch {
      // Fallback gracefully if cross-origin cover blocks canvas draw
    }

    ctx.fillStyle = theme.ink;
    ctx.font = '700 48px "Cormorant Upright", Georgia, serif';
    ctx.textBaseline = 'top';
    ctx.fillText(track.title.slice(0, 28), textStartX, 122);

    ctx.fillStyle = theme.accent;
    ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(track.artist.slice(0, 36), textStartX, 184);

    // Render lyric lines (context dimmed + selected bold)
    const displayRows: Array<{ text: string; selected: boolean }> = [];
    if (prevContextIdx !== null && getLineText(prevContextIdx)) {
      displayRows.push({ text: getLineText(prevContextIdx), selected: false });
    }
    for (const idx of sortedSelected) {
      const t = getLineText(idx);
      if (t) displayRows.push({ text: t, selected: true });
    }
    if (nextContextIdx !== null && getLineText(nextContextIdx)) {
      displayRows.push({ text: getLineText(nextContextIdx), selected: false });
    }

    const totalSel = sortedSelected.length;
    const selFontPx = totalSel >= 4 ? 42 : totalSel >= 3 ? 48 : 54;
    const ctxFontPx = Math.round(selFontPx * 0.72);
    const maxW = 848;
    let y = 330;

    for (const item of displayRows) {
      const px = item.selected ? selFontPx : ctxFontPx;
      ctx.font = `${item.selected ? 700 : 500} ${px}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = item.selected ? theme.ink : theme.muted;

      const words = item.text.split(/\s+/).filter(Boolean);
      let lineBuf = '';
      for (const w of words) {
        const test = lineBuf ? `${lineBuf} ${w}` : w;
        if (ctx.measureText(test).width > maxW && lineBuf) {
          ctx.fillText(lineBuf, 112, y);
          y += Math.round(px * 1.32);
          lineBuf = w;
        } else {
          lineBuf = test;
        }
      }
      if (lineBuf) {
        ctx.fillText(lineBuf, 112, y);
        y += Math.round(px * 1.62);
      }
      if (y > 1060) break;
    }

    // Footer divider
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(112, 1136);
    ctx.lineTo(968, 1136);
    ctx.stroke();

    // Footer: transparent /zoned-logo.png + noticeably larger Zoned wordmark
    let wordmarkX = 112;
    try {
      const logoImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = '/zoned-logo.png';
      });
      ctx.drawImage(logoImg, 112, 1164, 68, 68);
      wordmarkX = 196;
    } catch {
      // Fallback if logo fails
    }

    ctx.fillStyle = theme.accent;
    ctx.font = '700 58px "Cormorant Upright", Georgia, serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('Zoned', wordmarkX, 1198);

    ctx.fillStyle = theme.muted;
    ctx.font = '500 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('LYRIC CARD', 968, 1198);

    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    );
  };

  const handleSavePng = async () => {
    setExporting(true);
    try {
      const blob = await renderCardToBlob();
      if (!blob) throw new Error('Could not generate PNG');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${track.title.replace(/[^a-z0-9_-]/gi, '_')}_zoned_lyric_card.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1200);
      onToast?.('Saved Lyric Card PNG!');
    } catch {
      onToast?.('Could not export Lyric Card PNG.');
    } finally {
      setExporting(false);
    }
  };

  const handleNativeShare = async () => {
    setExporting(true);
    try {
      const blob = await renderCardToBlob();
      if (!blob) throw new Error('Could not generate card');
      const file = new File(
        [blob],
        `${track.title.replace(/[^a-z0-9_-]/gi, '_')}_zoned_lyric_card.png`,
        { type: 'image/png' }
      );
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `${track.title} — ${track.artist}`,
          text: sortedSelected.map((i) => getLineText(i)).join('\n'),
          files: [file],
        });
        onToast?.('Shared Lyric Card!');
      } else {
        await handleSavePng();
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        await handleSavePng();
      }
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      data-testid="share-lyric-studio"
      className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Share Lyric Card Studio"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#101014] border border-white/[0.1] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between shrink-0">
          <div>
            <h3 className="font-zoned-heading text-2xl text-white">Share Lyric Card</h3>
            <p className="text-[11px] text-zinc-400">
              Preview card &amp; select up to 5 lyric lines
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Share Lyric Card Studio"
            className="w-9 h-9 rounded-full bg-white/[0.06] text-zinc-300 flex items-center justify-center"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Interactive Live Card Preview */}
          <div
            data-testid="share-lyric-preview-card"
            style={{
              backgroundColor: theme.bg,
              borderColor: theme.border,
              color: theme.ink,
            }}
            className="rounded-2xl border p-5 space-y-5 shadow-xl"
          >
            <div className="flex items-center gap-3">
              <img
                src={track.cover}
                alt={track.title}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-xl object-cover shrink-0 border border-white/10"
              />
              <div className="min-w-0">
                <div className="font-zoned-heading text-lg font-bold truncate" style={{ color: theme.ink }}>
                  {track.title}
                </div>
                <div className="text-xs font-medium truncate" style={{ color: theme.accent }}>
                  {track.artist}
                </div>
              </div>
            </div>

            <div className="space-y-2 py-2">
              {prevContextIdx !== null && getLineText(prevContextIdx) && (
                <p className="text-sm font-medium leading-snug opacity-55" style={{ color: theme.muted }}>
                  {getLineText(prevContextIdx)}
                </p>
              )}
              {sortedSelected.map((idx) => (
                <p
                  key={idx}
                  className="text-lg sm:text-xl font-bold leading-snug"
                  style={{ color: theme.ink }}
                >
                  {getLineText(idx)}
                </p>
              ))}
              {nextContextIdx !== null && getLineText(nextContextIdx) && (
                <p className="text-sm font-medium leading-snug opacity-55" style={{ color: theme.muted }}>
                  {getLineText(nextContextIdx)}
                </p>
              )}
            </div>

            {/* Footer with transparent /zoned-logo.png + noticeably larger Zoned wordmark */}
            <div
              className="pt-3.5 border-t flex items-center justify-between"
              style={{ borderColor: theme.border }}
            >
              <div className="flex items-center gap-2.5">
                <ZonedLogo size={32} />
                <span
                  className="font-zoned-brand text-3xl font-bold leading-none"
                  style={{ color: theme.accent }}
                >
                  Zoned
                </span>
              </div>
              <span
                className="font-mono-num text-[10px] uppercase tracking-[0.2em]"
                style={{ color: theme.muted }}
              >
                LYRIC CARD
              </span>
            </div>
          </div>

          {/* Card Theme & Pro Context Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {CARD_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setThemeId(t.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                    themeId === t.id
                      ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                      : 'bg-white/[0.05] border-white/[0.08] text-zinc-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowContextLines((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border flex items-center gap-1.5 ${
                showContextLines
                  ? 'bg-[#7B1E30]/30 border-[#C2465C]/60 text-[#F4D3DA]'
                  : 'bg-white/[0.05] border-white/[0.08] text-zinc-400'
              }`}
            >
              <Sparkles size={12} />
              <span>Context Lines: {showContextLines ? 'ON' : 'OFF'}</span>
              <span className="font-mono-num text-[9px] uppercase px-1 py-0.2 rounded bg-black/40 text-[#E37C8F]">
                PRO
              </span>
            </button>
          </div>

          {/* Interactive Multi-Line Picker (up to 5 lines) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="uppercase tracking-wider text-zinc-400 font-medium">
                Tap lines to highlight ({selectedIndices.length}/5)
              </span>
              <span className="font-mono-num text-[10px] text-[#C2465C]">PRO MULTI-SELECT</span>
            </div>
            <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
              {lyrics.map((ln, idx) => {
                const picked = selectedIndices.includes(idx);
                return (
                  <button
                    key={`${ln.time}-${idx}`}
                    type="button"
                    onClick={() => toggleLineSelection(idx)}
                    className={`w-full px-3 py-2 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                      picked
                        ? 'bg-[#7B1E30]/30 border-[#C2465C]/60 text-white font-semibold'
                        : 'bg-[#16161B] border-white/[0.05] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span className="truncate">{getLineText(idx)}</span>
                    {picked && <Check size={13} className="text-[#E37C8F] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions: Native Share + Save PNG */}
        <div className="px-5 py-4 border-t border-white/[0.07] bg-[#121216] flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={exporting}
            onClick={handleSavePng}
            className="flex-1 min-h-[44px] rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-semibold text-zinc-100 flex items-center justify-center gap-2"
          >
            <Download size={15} />
            <span>Save PNG</span>
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleNativeShare}
            className="flex-1 min-h-[44px] rounded-xl bg-[#7B1E30] hover:bg-[#912439] text-white z-accent-btn text-xs font-semibold flex items-center justify-center gap-2"
          >
            <Share2 size={15} />
            <span>{exporting ? 'Preparing...' : 'Share'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
