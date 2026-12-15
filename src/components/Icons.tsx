import React from 'react';

// Transparent PNG Zoned mark rendered cleanly across Audio, Video, Onboarding, and Share Cards
export const ZonedLogo: React.FC<{ size?: number; mode?: 'music' | 'video'; className?: string }> = ({
  size = 38,
  mode = 'music',
  className = '',
}) => (
  <img
    src="/zoned-logo.png"
    alt="Zoned"
    width={size}
    height={size}
    draggable={false}
    style={{
      width: size,
      height: size,
      filter: mode === 'video' ? 'hue-rotate(-14deg) saturate(0.92)' : undefined,
    }}
    className={`object-contain select-none shrink-0 ${className}`}
  />
);

// Signature upright Cormorant Upright "Zoned" wordmark (crisp, upright, un-slashed capital Z)
export const ZonedWordmark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`inline-flex items-baseline font-zoned-brand font-bold tracking-tight zoned-header-wordmark ${className}`}>
    Zoned
  </span>
);

// Preserved Bottom Navigation SVGs verbatim from zoned_full_codebase.txt
export const NavHomeIcon: React.FC<{ size?: number }> = ({ size = 23 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12.5 3.247a1 1 0 0 0-1 0L4 7.577V20h4.5v-6a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v6H20V7.577l-7.5-4.33z" />
  </svg>
);

export const NavDiscoverIcon: React.FC<{ size?: number }> = ({ size = 23 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" fill="currentColor" stroke="none" />
  </svg>
);

export const NavFlowIcon: React.FC<{ size?: number }> = ({ size = 23 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <rect x="5" y="3" width="14" height="18" rx="3" />
    <path d="M10 9.5v5l4.5-2.5z" fill="currentColor" stroke="none" />
  </svg>
);

// Allowed Icon Update #2: Video Mode Flip Tab Icon — two stacked matte dark rectangles with square artwork cutouts inside,
// bottom card straight and upper card slightly inclined.
export const NavFlipIcon: React.FC<{ size?: number }> = ({ size = 23 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    aria-hidden="true"
  >
    {/* Bottom straight matte rectangle + inner square cutout */}
    <rect x="4" y="4.5" width="12.5" height="16" rx="2.2" fill="#141418" stroke="currentColor" />
    <rect x="6.5" y="7" width="7.5" height="7.5" rx="1" fill="none" stroke="currentColor" strokeOpacity="0.6" strokeWidth="1.4" />
    {/* Upper slightly inclined matte rectangle + inner square cutout */}
    <g transform="rotate(9 14 12)">
      <rect x="8.2" y="3.5" width="12.5" height="16" rx="2.2" fill="#1B1B20" stroke="currentColor" />
      <rect x="10.7" y="6" width="7.5" height="7.5" rx="1" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.4" />
    </g>
  </svg>
);

export const NavLibraryIcon: React.FC<{ size?: number }> = ({ size = 23 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.1"
    aria-hidden="true"
  >
    <path d="M4 19.5V4.5M9 19.5V4.5M14 4.5l6 15" />
  </svg>
);

// Heart (Main Player & Offline Flow strictly)
export const HeartIcon: React.FC<{ filled?: boolean; size?: number; className?: string }> = ({
  filled = false,
  size = 22,
  className = '',
}) =>
  filled ? (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    </svg>
  ) : (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={className}
      aria-hidden="true"
    >
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  );

// Allowed Icon Update #1: Star (Online Flow & Wishlist strictly)
export const StarIcon: React.FC<{ filled?: boolean; size?: number; className?: string }> = ({
  filled = false,
  size = 22,
  className = '',
}) =>
  filled ? (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2.4l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.3l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.4z" />
    </svg>
  ) : (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <polygon points="12 2.6 14.9 8.5 21.4 9.45 16.7 14 17.8 20.5 12 17.4 6.2 20.5 7.3 14 2.6 9.45 9.1 8.5 12 2.6" />
    </svg>
  );

export const PlayIcon: React.FC<{ size?: number }> = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5v14l11-7z" />
  </svg>
);

export const PauseIcon: React.FC<{ size?: number }> = ({ size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="6" y="5" width="4.2" height="14" rx="1" />
    <rect x="13.8" y="5" width="4.2" height="14" rx="1" />
  </svg>
);

export const PrevIcon: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
  </svg>
);

export const NextIcon: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
  </svg>
);

export const ShuffleIcon: React.FC<{ size?: number }> = ({ size = 21 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
  </svg>
);

// Single circular clockwise Repeat icon matching Image 3 (with centered mini dot for Repeat One)
export const RepeatIcon: React.FC<{ size?: number; one?: boolean }> = ({ size = 21, one = false }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.1"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5" />
    <path d="M20 4v4.5h-4.5" />
    {one && <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />}
  </svg>
);

// Termux Flow Lyrics icon matching Image 3 (3 lines + tiny music note at bottom-right)
export const LyricsNoteIcon: React.FC<{ size?: number; className?: string }> = ({
  size = 20,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M4 6h14" />
    <path d="M4 11h11" />
    <path d="M4 16h7" />
    <path d="M16.5 18.2V11.8l4-1v5.8" />
    <circle cx="15.1" cy="18.3" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="19.1" cy="16.9" r="1.5" fill="currentColor" stroke="none" />
  </svg>
);

export const PipIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <rect x="11" y="11" width="8" height="6" rx="1" fill="currentColor" />
  </svg>
);

export const QueuesIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M3 6h18M3 12h14M3 18h10" />
  </svg>
);

export const SeekBack10Icon: React.FC<{ size?: number }> = ({ size = 21 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4.5 13A7.5 7.5 0 1 0 12 5.5H9.3" />
    <path d="M11.6 3.2L8.9 5.5l2.7 2.3" />
    <text x="12" y="16" textAnchor="middle" fill="currentColor" stroke="none" fontSize="8.2" fontWeight="800">
      10
    </text>
  </svg>
);

export const SeekFwd10Icon: React.FC<{ size?: number }> = ({ size = 21 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M19.5 13A7.5 7.5 0 1 1 12 5.5h2.7" />
    <path d="M12.4 3.2l2.7 2.3-2.7 2.3" />
    <text x="12" y="16" textAnchor="middle" fill="currentColor" stroke="none" fontSize="8.2" fontWeight="800">
      10
    </text>
  </svg>
);

export const GoogleGIcon: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);
