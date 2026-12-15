import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

export type CropShape = 'circle' | 'square' | 'banner';

export interface ImageCropperModalProps {
  open: boolean;
  imageSrc: string | null;
  shape: CropShape;
  title?: string;
  lightMode?: boolean;
  onCancel: () => void;
  onApply: (croppedDataUrl: string) => void;
}

const FRAME_DIMS: Record<CropShape, { width: number; height: number; outW: number; outH: number }> = {
  circle: { width: 280, height: 280, outW: 512, outH: 512 },
  square: { width: 280, height: 280, outW: 512, outH: 512 },
  banner: { width: 320, height: 120, outW: 1080, outH: Math.round(1080 / (320 / 120)) },
};

const MIN_ZOOM = 1.0;
const MAX_ZOOM = 4.0;
const ZOOM_STEP = 0.05;

export const ImageCropperModal: React.FC<ImageCropperModalProps> = ({
  open,
  imageSrc,
  shape,
  title,
  lightMode = false,
  onCancel,
  onApply,
}) => {
  const dims = FRAME_DIMS[shape];
  const [imageReady, setImageReady] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [exporting, setExporting] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const zoomRef = useRef(1);
  const offsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);

  zoomRef.current = zoom;
  offsetRef.current = offset;

  const clampOffset = useCallback(
    (x: number, y: number, z: number) => {
      const img = imgRef.current;
      if (!img || !img.naturalWidth || !img.naturalHeight) return { x: 0, y: 0 };
      const baseScale = Math.max(dims.width / img.naturalWidth, dims.height / img.naturalHeight) * z;
      const dw = img.naturalWidth * baseScale;
      const dh = img.naturalHeight * baseScale;
      const maxX = Math.max(0, (dw - dims.width) / 2);
      const maxY = Math.max(0, (dh - dims.height) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    [dims.width, dims.height]
  );

  const drawPreview = useCallback(
    (z: number, off: { x: number; y: number }) => {
      const canvas = canvasRef.current;
      const img = imgRef.current;
      if (!canvas || !img || !img.naturalWidth || !img.naturalHeight) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(dims.width * dpr);
      const targetH = Math.round(dims.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = lightMode ? '#E9E2E5' : '#0B0B0D';
      ctx.fillRect(0, 0, dims.width, dims.height);

      const baseScale = Math.max(dims.width / img.naturalWidth, dims.height / img.naturalHeight) * z;
      const dw = img.naturalWidth * baseScale;
      const dh = img.naturalHeight * baseScale;
      const maxX = Math.max(0, (dw - dims.width) / 2);
      const maxY = Math.max(0, (dh - dims.height) / 2);
      const cx = Math.max(-maxX, Math.min(maxX, off.x));
      const cy = Math.max(-maxY, Math.min(maxY, off.y));
      const dx = (dims.width - dw) / 2 + cx;
      const dy = (dims.height - dh) / 2 + cy;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    },
    [dims.width, dims.height, lightMode]
  );

  // Load selected image into an off-DOM Image instance so canvas draws exact aspect-cover framing
  useEffect(() => {
    if (!open || !imageSrc) {
      imgRef.current = null;
      setImageReady(false);
      return;
    }

    let cancelled = false;
    setImageReady(false);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    zoomRef.current = 1;
    offsetRef.current = { x: 0, y: 0 };
    pointersRef.current.clear();
    dragRef.current = null;
    pinchRef.current = null;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      imgRef.current = img;
      setImageReady(true);
    };
    img.onerror = () => {
      if (cancelled) return;
      imgRef.current = null;
      setImageReady(false);
    };
    img.src = imageSrc;

    return () => {
      cancelled = true;
    };
  }, [open, imageSrc, shape]);

  // Redraw preview canvas smoothly whenever image loads, zoom changes, or pan updates
  useEffect(() => {
    if (!open || !imageReady) return;
    const raf = window.requestAnimationFrame(() => {
      drawPreview(zoom, offset);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, imageReady, zoom, offset, drawPreview]);

  const updateZoom = useCallback(
    (nextZoom: number) => {
      const clampedZ = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(nextZoom * 100) / 100));
      const nextOff = clampOffset(offsetRef.current.x, offsetRef.current.y, clampedZ);
      zoomRef.current = clampedZ;
      offsetRef.current = nextOff;
      setZoom(clampedZ);
      setOffset(nextOff);
    },
    [clampOffset]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      dragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: offsetRef.current.x,
        origY: offsetRef.current.y,
      };
      pinchRef.current = null;
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchRef.current = { startDist: Math.max(12, dist), startZoom: zoomRef.current };
      dragRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    e.preventDefault();
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const scaleRatio = dist / pinchRef.current.startDist;
      updateZoom(pinchRef.current.startZoom * scaleRatio);
      return;
    }

    if (pointersRef.current.size === 1 && dragRef.current) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      const nextOff = clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy, zoomRef.current);
      offsetRef.current = nextOff;
      setOffset(nextOff);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}

    if (pointersRef.current.size === 1) {
      const [remaining] = Array.from(pointersRef.current.values());
      dragRef.current = {
        startX: remaining.x,
        startY: remaining.y,
        origX: offsetRef.current.x,
        origY: offsetRef.current.y,
      };
      pinchRef.current = null;
    } else if (pointersRef.current.size === 0) {
      dragRef.current = null;
      pinchRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = -e.deltaY * 0.0025;
    updateZoom(zoomRef.current + delta);
  };

  const handleExportCrop = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight || exporting) return;
    setExporting(true);
    try {
      const outCanvas = document.createElement('canvas');
      outCanvas.width = dims.outW;
      outCanvas.height = dims.outH;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) {
        if (imageSrc) onApply(imageSrc);
        return;
      }

      // Scale preview pan offsets proportionally to the high-res 1080/512 export canvas
      const scaleX = dims.outW / dims.width;
      const scaleY = dims.outH / dims.height;
      const exportBaseScale =
        Math.max(dims.outW / img.naturalWidth, dims.outH / img.naturalHeight) * zoomRef.current;
      const dw = img.naturalWidth * exportBaseScale;
      const dh = img.naturalHeight * exportBaseScale;

      const clampedPreview = clampOffset(offsetRef.current.x, offsetRef.current.y, zoomRef.current);
      const dx = (dims.outW - dw) / 2 + clampedPreview.x * scaleX;
      const dy = (dims.outH - dh) / 2 + clampedPreview.y * scaleY;

      ctx.fillStyle = lightMode ? '#E9E2E5' : '#0B0B0D';
      ctx.fillRect(0, 0, dims.outW, dims.outH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, dx, dy, dw, dh);

      const dataUrl = outCanvas.toDataURL('image/jpeg', 0.9);
      outCanvas.width = 0;
      outCanvas.height = 0;
      onApply(dataUrl);
    } catch {
      if (imageSrc) onApply(imageSrc);
    } finally {
      setExporting(false);
    }
  };

  if (!open || !imageSrc) return null;

  const heading =
    title ||
    (shape === 'circle'
      ? 'Crop Profile Photo'
      : shape === 'banner'
      ? 'Crop Banner Wallpaper'
      : 'Crop Playlist Cover');

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onCancel}
      data-testid="image-cropper-modal"
    >
      <div
        className={`w-full max-w-md rounded-3xl border shadow-2xl overflow-hidden ${
          lightMode
            ? 'bg-[var(--card)] border-[var(--hairline)] text-[#240A10]'
            : 'bg-[#141417] border-white/[0.10] text-zinc-100'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-5 py-4 border-b ${
            lightMode ? 'border-[var(--hairline)]' : 'border-white/[0.08]'
          }`}
        >
          <div>
            <h3 className="zoned-heading text-xl font-semibold">{heading}</h3>
            <p className={`text-[11px] ${lightMode ? 'text-[var(--sub)]' : 'text-zinc-400'}`}>
              Drag to reposition • Pinch or slide to zoom
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close cropper"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
              lightMode
                ? 'bg-[var(--pill)] text-[#240A10] hover:bg-[#D8CAD0]'
                : 'bg-white/10 text-zinc-200 hover:bg-white/15'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive HTML5 Canvas Crop Stage (Aspect-Cover, Zero Stretching) */}
        <div className="px-5 py-6 flex flex-col items-center gap-5">
          <div
            className={`relative overflow-hidden select-none ${
              shape === 'circle' ? 'rounded-full' : 'rounded-2xl'
            } ring-2 ${lightMode ? 'ring-[#A8384F]/50 bg-[var(--pill)]' : 'ring-[#C2465C]/50 bg-black'}`}
            style={{ width: dims.width, height: dims.height }}
          >
            <canvas
              ref={canvasRef}
              width={dims.width}
              height={dims.height}
              data-testid="image-cropper-canvas"
              className="block cursor-grab active:cursor-grabbing select-none"
              style={{ width: dims.width, height: dims.height, touchAction: 'none' }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
            />

            {/* Subtle rule-of-thirds guide grid */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 border border-white/25"
              style={{
                borderRadius: shape === 'circle' ? '9999px' : '16px',
                backgroundImage:
                  'linear-gradient(to right, transparent 33.2%, rgba(255,255,255,0.16) 33.3%, transparent 33.7%, transparent 66.5%, rgba(255,255,255,0.16) 66.6%, transparent 67%), linear-gradient(to bottom, transparent 33.2%, rgba(255,255,255,0.16) 33.3%, transparent 33.7%, transparent 66.5%, rgba(255,255,255,0.16) 66.6%, transparent 67%)',
              }}
            />
          </div>

          {/* Zoom Controls (1.0x – 4.0x, step 0.05) */}
          <div className="w-full flex items-center gap-3">
            <button
              type="button"
              onClick={() => updateZoom(zoom - 0.2)}
              aria-label="Zoom out"
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                lightMode
                  ? 'bg-[var(--pill)] text-[#240A10] hover:bg-[#D8CAD0]'
                  : 'bg-white/[0.08] text-zinc-200 hover:bg-white/[0.14]'
              }`}
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <input
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={ZOOM_STEP}
              value={zoom}
              onChange={(e) => updateZoom(Number(e.target.value))}
              aria-label="Zoom level"
              className="z-range flex-1"
            />
            <button
              type="button"
              onClick={() => updateZoom(zoom + 0.2)}
              aria-label="Zoom in"
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                lightMode
                  ? 'bg-[var(--pill)] text-[#240A10] hover:bg-[#D8CAD0]'
                  : 'bg-white/[0.08] text-zinc-200 hover:bg-white/[0.14]'
              }`}
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                zoomRef.current = 1;
                offsetRef.current = { x: 0, y: 0 };
                setZoom(1);
                setOffset({ x: 0, y: 0 });
              }}
              aria-label="Reset crop"
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                lightMode
                  ? 'bg-[var(--pill)] text-[var(--sub)] hover:text-[#240A10]'
                  : 'bg-white/[0.08] text-zinc-400 hover:text-white'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Footer Actions */}
        <div
          className={`flex items-center justify-end gap-2.5 px-5 py-4 border-t ${
            lightMode ? 'border-[var(--hairline)]' : 'border-white/[0.08]'
          }`}
        >
          <button
            type="button"
            onClick={onCancel}
            className={`px-4 py-2 rounded-xl text-xs font-medium transition-colors ${
              lightMode
                ? 'bg-[var(--pill)] text-[#240A10] hover:bg-[#D8CAD0]'
                : 'bg-white/[0.08] text-zinc-200 hover:bg-white/[0.14]'
            }`}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!imageReady || exporting}
            onClick={handleExportCrop}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl disabled:opacity-50 text-[#FBF5F7] z-accent-btn text-xs font-semibold transition-colors ${
              lightMode
                ? 'bg-[#A8384F] hover:bg-[#B5435A]'
                : 'bg-[#7B1E30] hover:bg-[#93263B]'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>{exporting ? 'Saving…' : 'Apply Crop'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
