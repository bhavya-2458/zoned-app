import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, MapPin, MoreVertical, Pin, RotateCw, X } from 'lucide-react';
import { PauseIcon, PlayIcon, StarIcon } from './Icons';
import { safeFetchApiJson } from '../services/dataProvider';

interface CityPoint {
  name: string;
  lat: number;
  lon: number;
}

interface ChartLocation {
  code: string;
  country: string;
  city: string;
  lat: number;
  lon: number;
  cities: CityPoint[];
}

const WORLD_LOCATIONS: ChartLocation[] = [
  {
    code: 'in',
    country: 'India',
    city: 'Mumbai',
    lat: 19.08,
    lon: 72.88,
    cities: [
      { name: 'Mumbai', lat: 19.08, lon: 72.88 },
      { name: 'New Delhi', lat: 28.61, lon: 77.21 },
      { name: 'Bengaluru', lat: 12.97, lon: 77.59 },
      { name: 'Ahmedabad', lat: 23.02, lon: 72.57 },
      { name: 'Hyderabad', lat: 17.39, lon: 78.49 },
      { name: 'Kolkata', lat: 22.57, lon: 88.36 },
      { name: 'Jaipur', lat: 26.91, lon: 75.79 },
    ],
  },
  {
    code: 'jp',
    country: 'Japan',
    city: 'Tokyo',
    lat: 35.67,
    lon: 139.65,
    cities: [
      { name: 'Tokyo', lat: 35.67, lon: 139.65 },
      { name: 'Osaka', lat: 34.69, lon: 135.5 },
      { name: 'Kyoto', lat: 35.01, lon: 135.77 },
      { name: 'Sapporo', lat: 43.06, lon: 141.35 },
    ],
  },
  {
    code: 'kr',
    country: 'South Korea',
    city: 'Seoul',
    lat: 37.56,
    lon: 126.97,
    cities: [
      { name: 'Seoul', lat: 37.56, lon: 126.97 },
      { name: 'Busan', lat: 35.18, lon: 129.08 },
      { name: 'Incheon', lat: 37.46, lon: 126.71 },
    ],
  },
  {
    code: 'us',
    country: 'United States',
    city: 'New York',
    lat: 40.71,
    lon: -74.0,
    cities: [
      { name: 'New York', lat: 40.71, lon: -74.0 },
      { name: 'Los Angeles', lat: 34.05, lon: -118.24 },
      { name: 'Austin', lat: 30.27, lon: -97.74 },
      { name: 'Chicago', lat: 41.88, lon: -87.63 },
      { name: 'Miami', lat: 25.76, lon: -80.19 },
      { name: 'Seattle', lat: 47.61, lon: -122.33 },
    ],
  },
  {
    code: 'gb',
    country: 'United Kingdom',
    city: 'London',
    lat: 51.5,
    lon: -0.12,
    cities: [
      { name: 'London', lat: 51.5, lon: -0.12 },
      { name: 'Manchester', lat: 53.48, lon: -2.24 },
      { name: 'Glasgow', lat: 55.86, lon: -4.25 },
      { name: 'Bristol', lat: 51.45, lon: -2.59 },
    ],
  },
  {
    code: 'br',
    country: 'Brazil',
    city: 'Sao Paulo',
    lat: -23.55,
    lon: -46.63,
    cities: [
      { name: 'Sao Paulo', lat: -23.55, lon: -46.63 },
      { name: 'Rio de Janeiro', lat: -22.91, lon: -43.17 },
      { name: 'Salvador', lat: -12.97, lon: -38.51 },
    ],
  },
  {
    code: 'fr',
    country: 'France',
    city: 'Paris',
    lat: 48.85,
    lon: 2.35,
    cities: [
      { name: 'Paris', lat: 48.85, lon: 2.35 },
      { name: 'Lyon', lat: 45.76, lon: 4.84 },
      { name: 'Marseille', lat: 43.3, lon: 5.37 },
    ],
  },
  {
    code: 'ng',
    country: 'Nigeria',
    city: 'Lagos',
    lat: 6.52,
    lon: 3.37,
    cities: [
      { name: 'Lagos', lat: 6.52, lon: 3.37 },
      { name: 'Abuja', lat: 9.08, lon: 7.4 },
      { name: 'Port Harcourt', lat: 4.82, lon: 7.05 },
    ],
  },
  {
    code: 'de',
    country: 'Germany',
    city: 'Berlin',
    lat: 52.52,
    lon: 13.4,
    cities: [
      { name: 'Berlin', lat: 52.52, lon: 13.4 },
      { name: 'Munich', lat: 48.14, lon: 11.58 },
      { name: 'Hamburg', lat: 53.55, lon: 9.99 },
    ],
  },
  {
    code: 'au',
    country: 'Australia',
    city: 'Sydney',
    lat: -33.86,
    lon: 151.2,
    cities: [
      { name: 'Sydney', lat: -33.86, lon: 151.2 },
      { name: 'Melbourne', lat: -37.81, lon: 144.96 },
      { name: 'Brisbane', lat: -27.47, lon: 153.03 },
    ],
  },
  {
    code: 'ca',
    country: 'Canada',
    city: 'Toronto',
    lat: 43.65,
    lon: -79.38,
    cities: [
      { name: 'Toronto', lat: 43.65, lon: -79.38 },
      { name: 'Vancouver', lat: 49.28, lon: -123.12 },
      { name: 'Montreal', lat: 45.5, lon: -73.57 },
    ],
  },
  {
    code: 'mx',
    country: 'Mexico',
    city: 'Mexico City',
    lat: 19.43,
    lon: -99.13,
    cities: [
      { name: 'Mexico City', lat: 19.43, lon: -99.13 },
      { name: 'Guadalajara', lat: 20.66, lon: -103.35 },
      { name: 'Monterrey', lat: 25.69, lon: -100.32 },
    ],
  },
  {
    code: 'es',
    country: 'Spain',
    city: 'Madrid',
    lat: 40.42,
    lon: -3.7,
    cities: [
      { name: 'Madrid', lat: 40.42, lon: -3.7 },
      { name: 'Barcelona', lat: 41.39, lon: 2.17 },
      { name: 'Seville', lat: 37.39, lon: -5.98 },
    ],
  },
  {
    code: 'it',
    country: 'Italy',
    city: 'Milan',
    lat: 45.46,
    lon: 9.19,
    cities: [
      { name: 'Milan', lat: 45.46, lon: 9.19 },
      { name: 'Rome', lat: 41.9, lon: 12.5 },
      { name: 'Naples', lat: 40.85, lon: 14.27 },
    ],
  },
  {
    code: 'ar',
    country: 'Argentina',
    city: 'Buenos Aires',
    lat: -34.6,
    lon: -58.38,
    cities: [
      { name: 'Buenos Aires', lat: -34.6, lon: -58.38 },
      { name: 'Cordoba', lat: -31.42, lon: -64.18 },
    ],
  },
  {
    code: 'se',
    country: 'Sweden',
    city: 'Stockholm',
    lat: 59.33,
    lon: 18.07,
    cities: [
      { name: 'Stockholm', lat: 59.33, lon: 18.07 },
      { name: 'Gothenburg', lat: 57.71, lon: 11.97 },
    ],
  },
  {
    code: 'id',
    country: 'Indonesia',
    city: 'Jakarta',
    lat: -6.2,
    lon: 106.85,
    cities: [
      { name: 'Jakarta', lat: -6.2, lon: 106.85 },
      { name: 'Bali', lat: -8.34, lon: 115.09 },
    ],
  },
  {
    code: 'tr',
    country: 'Turkey',
    city: 'Istanbul',
    lat: 41.01,
    lon: 28.98,
    cities: [
      { name: 'Istanbul', lat: 41.01, lon: 28.98 },
      { name: 'Ankara', lat: 39.93, lon: 32.86 },
    ],
  },
  {
    code: 'za',
    country: 'South Africa',
    city: 'Johannesburg',
    lat: -26.2,
    lon: 28.05,
    cities: [
      { name: 'Johannesburg', lat: -26.2, lon: 28.05 },
      { name: 'Cape Town', lat: -33.92, lon: 18.42 },
    ],
  },
  {
    code: 'ph',
    country: 'Philippines',
    city: 'Manila',
    lat: 14.6,
    lon: 120.98,
    cities: [
      { name: 'Manila', lat: 14.6, lon: 120.98 },
      { name: 'Cebu', lat: 10.32, lon: 123.89 },
    ],
  },
];

const INDIA_LOCATION = WORLD_LOCATIONS[0];

// Simplified low-contrast continent outlines ([lat, lon] polygons) for matte wireframe globe
const CONTINENT_POLYGONS: Array<Array<[number, number]>> = [
  [
    [36, -9], [44, -9], [52, 4], [58, 12], [68, 25], [70, 60], [72, 105], [66, 142],
    [55, 138], [42, 132], [32, 121], [22, 114], [12, 108], [6, 103], [16, 97],
    [22, 90], [20, 86], [8, 77], [15, 73], [24, 68], [26, 56], [13, 44], [28, 35],
    [36, 28], [40, 18], [36, -9],
  ],
  [
    [31, 130], [35, 136], [39, 141], [44, 144], [43, 140], [36, 134], [31, 130],
  ],
  [
    [9.5, 80], [7.5, 81.8], [6, 80.5], [7.5, 79.8], [9.5, 80],
  ],
  [
    [5, 95], [-6, 106], [-8, 116], [-6, 114], [-3, 103], [5, 95],
  ],
  [
    [35, -6], [33, 10], [31, 32], [12, 44], [2, 41], [-12, 40], [-26, 33],
    [-34, 20], [-22, 14], [-5, 11], [5, 2], [6, -10], [16, -17], [30, -10], [35, -6],
  ],
  [
    [68, -162], [68, -120], [60, -95], [52, -56], [42, -70], [28, -81], [22, -97],
    [10, -84], [16, -95], [24, -109], [34, -120], [50, -128], [60, -148], [68, -162],
  ],
  [
    [11, -74], [8, -60], [-5, -35], [-22, -41], [-38, -58], [-54, -68],
    [-40, -73], [-18, -71], [-2, -80], [11, -74],
  ],
  [
    [-12, 131], [-14, 143], [-28, 153], [-38, 146], [-34, 115], [-21, 114], [-12, 131],
  ],
  [
    [50, -5], [58, -5], [58, -1], [51, 1], [50, -5],
  ],
];

export interface ChartSong {
  rank: number;
  id: string;
  title: string;
  artist: string;
  album: string;
  cover: string;
  previewUrl: string;
  duration: number;
}

interface WorldChartsGlobeProps {
  onPauseMainAudio: () => void;
  onAddWishlist: (song: ChartSong) => void;
  wishlistedIds: Set<string>;
  lightMode?: boolean;
  pinnedCountries?: string[];
  top10Mode?: boolean;
  cityFocus?: string;
  onTogglePinnedCountry?: (code: string) => void;
  onToggleTop10?: (next: boolean) => void;
  onSetCityFocus?: (city: string) => void;
}

const DEG = Math.PI / 180;

function projectPoint(
  latDeg: number,
  lonDeg: number,
  centerLatDeg: number,
  centerLonDeg: number,
  cx: number,
  cy: number,
  r: number
): { x: number; y: number; visible: boolean; z: number } {
  const phi = latDeg * DEG;
  const phi0 = centerLatDeg * DEG;
  const dLam = (lonDeg - centerLonDeg) * DEG;

  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const cosPhi0 = Math.cos(phi0);
  const sinPhi0 = Math.sin(phi0);
  const cosDLam = Math.cos(dLam);

  const z = sinPhi0 * sinPhi + cosPhi0 * cosPhi * cosDLam;
  const x = cx + r * cosPhi * Math.sin(dLam);
  const y = cy - r * (cosPhi0 * sinPhi - sinPhi0 * cosPhi * cosDLam);

  return { x, y, visible: z >= -0.02, z };
}

function drawWireframeGlobe(
  canvas: HTMLCanvasElement | null,
  centerLat: number,
  centerLon: number,
  selectedLoc: ChartLocation,
  activeCity: CityPoint,
  pinnedCodes: Set<string>,
  showActivePin: boolean,
  pulsePhase: number,
  lightMode: boolean
) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.44;
  const scale = w / 240;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  const bg = ctx.createRadialGradient(cx - r * 0.18, cy - r * 0.22, r * 0.08, cx, cy, r);
  if (lightMode) {
    bg.addColorStop(0, '#EBE1E5');
    bg.addColorStop(0.72, '#DDD0D5');
    bg.addColorStop(1, '#CCBFC5');
  } else {
    bg.addColorStop(0, '#1D1D21');
    bg.addColorStop(0.7, '#121215');
    bg.addColorStop(1, '#0A0A0D');
  }
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.clip();

  // Muted continent silhouettes
  ctx.fillStyle = lightMode ? 'rgba(123, 30, 48, 0.18)' : 'rgba(116, 118, 128, 0.28)';
  ctx.strokeStyle = lightMode ? 'rgba(90, 26, 40, 0.28)' : 'rgba(176, 178, 190, 0.22)';
  ctx.lineWidth = Math.max(1, scale);

  for (const poly of CONTINENT_POLYGONS) {
    let anyVisible = false;
    const pts = poly.map(([lat, lon]) => {
      const p = projectPoint(lat, lon, centerLat, centerLon, cx, cy, r);
      if (p.z > 0.05) anyVisible = true;
      return p;
    });
    if (!anyVisible) continue;

    ctx.beginPath();
    let started = false;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (!p.visible) {
        started = false;
        continue;
      }
      if (!started) {
        ctx.moveTo(p.x, p.y);
        started = true;
      } else {
        ctx.lineTo(p.x, p.y);
      }
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Wireframe latitude graticule lines
  ctx.strokeStyle = lightMode ? 'rgba(24, 20, 22, 0.12)' : 'rgba(255, 255, 255, 0.11)';
  ctx.lineWidth = 0.85 * scale;
  for (let lat = -60; lat <= 60; lat += 20) {
    ctx.beginPath();
    let drawing = false;
    for (let lon = -180; lon <= 180; lon += 5) {
      const p = projectPoint(lat, lon, centerLat, centerLon, cx, cy, r);
      if (p.visible) {
        if (!drawing) {
          ctx.moveTo(p.x, p.y);
          drawing = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      } else {
        drawing = false;
      }
    }
    ctx.stroke();
  }

  // Wireframe longitude meridians
  for (let lon = -180; lon < 180; lon += 20) {
    ctx.beginPath();
    let drawing = false;
    for (let lat = -85; lat <= 85; lat += 5) {
      const p = projectPoint(lat, lon, centerLat, centerLon, cx, cy, r);
      if (p.visible) {
        if (!drawing) {
          ctx.moveTo(p.x, p.y);
          drawing = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      } else {
        drawing = false;
      }
    }
    ctx.stroke();
  }

  // Interactive country dots on the front hemisphere
  for (const loc of WORLD_LOCATIONS) {
    if (loc.code === selectedLoc.code) continue;
    const p = projectPoint(loc.lat, loc.lon, centerLat, centerLon, cx, cy, r);
    if (p.z <= 0.14) continue;
    const isPinned = pinnedCodes.has(loc.code);
    ctx.beginPath();
    ctx.arc(p.x, p.y, (isPinned ? 3.5 : 2.3) * scale, 0, Math.PI * 2);
    ctx.fillStyle = isPinned
      ? '#C2465C'
      : lightMode
      ? 'rgba(24, 20, 22, 0.42)'
      : 'rgba(244, 244, 245, 0.42)';
    ctx.fill();
  }

  // Active crimson location pin on the exact city/state
  if (showActivePin && activeCity) {
    const pin = projectPoint(activeCity.lat, activeCity.lon, centerLat, centerLon, cx, cy, r);
    if (pin.z > 0.05) {
      const haloR = (11 + Math.sin(pulsePhase) * 2.2) * scale;
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, haloR, 0, Math.PI * 2);
      ctx.fillStyle = lightMode ? 'rgba(123, 30, 48, 0.24)' : 'rgba(217, 56, 72, 0.28)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pin.x, pin.y, 5.4 * scale, 0, Math.PI * 2);
      ctx.fillStyle = lightMode ? '#7B1E30' : '#D93848';
      ctx.fill();
      ctx.strokeStyle = lightMode ? '#FFFFFF' : 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.4 * scale;
      ctx.stroke();
    }
  }

  ctx.restore();

  // Outer hairline rim
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = lightMode ? 'rgba(24, 20, 22, 0.2)' : 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.2 * scale;
  ctx.stroke();
}

export const WorldChartsGlobe: React.FC<WorldChartsGlobeProps> = ({
  onPauseMainAudio,
  onAddWishlist,
  wishlistedIds,
  lightMode = false,
  pinnedCountries = ['in'],
  top10Mode = false,
  cityFocus = '',
  onTogglePinnedCountry,
  onToggleTop10,
  onSetCityFocus,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spotlightCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastTapRef = useRef(0);
  const spotlightCloseTimerRef = useRef<number | null>(null);

  const [selectedLoc, setSelectedLoc] = useState<ChartLocation>(INDIA_LOCATION);
  const [selectedCity, setSelectedCity] = useState<CityPoint>(INDIA_LOCATION.cities[0]);
  const [tracks, setTracks] = useState<ChartSong[]>([]);
  const [loading, setLoading] = useState(true);
  const [spinning, setSpinning] = useState(false);
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [spotlightLanded, setSpotlightLanded] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [localTop10, setLocalTop10] = useState<boolean>(top10Mode);

  // Country & City Filter Sheet (⋮ menu)
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterCountryCodes, setFilterCountryCodes] = useState<string[]>([]); // empty = All Countries

  useEffect(() => {
    setLocalTop10(top10Mode);
  }, [top10Mode]);

  const effectiveTop10 = onToggleTop10 ? top10Mode : localTop10;
  const chartLimit = effectiveTop10 ? 10 : 5;

  const pinnedSet = useMemo(
    () => new Set(pinnedCountries.map((c) => c.toLowerCase())),
    [pinnedCountries]
  );

  // 3D rotation, drag inertia & timed cubic-ease-out spin refs
  const curLonRef = useRef<number>(INDIA_LOCATION.cities[0].lon);
  const curLatRef = useRef<number>(INDIA_LOCATION.cities[0].lat);
  const velLonRef = useRef<number>(0);
  const velLatRef = useRef<number>(0);
  const pinVisibleRef = useRef<boolean>(true);
  const spinningRef = useRef<boolean>(false);

  const spinAnimRef = useRef<{
    active: boolean;
    startTime: number;
    durationMs: number;
    startLon: number;
    startLat: number;
    endLon: number;
    endLat: number;
    openSpotlight: boolean;
  }>({
    active: false,
    startTime: 0,
    durationMs: 1650,
    startLon: INDIA_LOCATION.lon,
    startLat: INDIA_LOCATION.lat,
    endLon: INDIA_LOCATION.lon,
    endLat: INDIA_LOCATION.lat,
    openSpotlight: false,
  });

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, lastX: 0, lastY: 0 });

  const loadCountryChart = useCallback(async (loc: ChartLocation, limit: number) => {
    setLoading(true);
    try {
      const data = await safeFetchApiJson<{ tracks?: ChartSong[] }>(
        `/api/itunes/chart/${loc.code}?label=${encodeURIComponent(loc.country)}&limit=${limit}`
      );
      setTracks((data?.tracks || []).slice(0, limit));
    } catch {
      setTracks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCountryChart(selectedLoc, chartLimit);
  }, [selectedLoc, chartLimit, loadCountryChart]);

  useEffect(() => {
    return () => {
      previewAudioRef.current?.pause();
      if (spotlightCloseTimerRef.current) {
        window.clearTimeout(spotlightCloseTimerRef.current);
      }
    };
  }, []);

  const rafIdRef = useRef<number>(0);
  const selectedLocRef = useRef<ChartLocation>(selectedLoc);
  const selectedCityRef = useRef<CityPoint>(selectedCity);
  const pinnedSetRef = useRef<Set<string>>(pinnedSet);
  const lightModeRef = useRef<boolean>(lightMode);

  selectedLocRef.current = selectedLoc;
  selectedCityRef.current = selectedCity;
  pinnedSetRef.current = pinnedSet;
  lightModeRef.current = lightMode;

  const paintAllCanvases = useCallback((pulsePhase = 0) => {
    drawWireframeGlobe(
      canvasRef.current,
      curLatRef.current,
      curLonRef.current,
      selectedLocRef.current,
      selectedCityRef.current,
      pinnedSetRef.current,
      pinVisibleRef.current,
      pulsePhase,
      lightModeRef.current
    );
    if (spotlightCanvasRef.current) {
      drawWireframeGlobe(
        spotlightCanvasRef.current,
        curLatRef.current,
        curLonRef.current,
        selectedLocRef.current,
        selectedCityRef.current,
        pinnedSetRef.current,
        pinVisibleRef.current,
        pulsePhase,
        lightModeRef.current
      );
    }
  }, []);

  const scheduleRender = useCallback(() => {
    if (rafIdRef.current) return;
    const step = (now: number) => {
      rafIdRef.current = 0;
      let keepGoing = false;

      if (spinAnimRef.current.active) {
        const anim = spinAnimRef.current;
        const elapsed = now - anim.startTime;
        const t = Math.min(1, Math.max(0, elapsed / anim.durationMs));
        // Smooth cubic ease-out deceleration
        const eased = 1 - Math.pow(1 - t, 3);
        curLonRef.current = anim.startLon + (anim.endLon - anim.startLon) * eased;
        curLatRef.current = anim.startLat + (anim.endLat - anim.startLat) * eased;

        if (t >= 1) {
          curLonRef.current = ((anim.endLon + 540) % 360) - 180;
          curLatRef.current = anim.endLat;
          anim.active = false;
          spinningRef.current = false;
          pinVisibleRef.current = true;
          setSpinning(false);
          if (anim.openSpotlight) {
            setSpotlightLanded(true);
            if (spotlightCloseTimerRef.current) {
              window.clearTimeout(spotlightCloseTimerRef.current);
            }
            spotlightCloseTimerRef.current = window.setTimeout(() => {
              setSpotlightOpen(false);
              setSpotlightLanded(false);
            }, 1050);
          }
        } else {
          keepGoing = true;
        }
      } else if (!dragRef.current.active) {
        if (Math.abs(velLonRef.current) > 0.03 || Math.abs(velLatRef.current) > 0.03) {
          curLonRef.current = ((curLonRef.current + velLonRef.current + 540) % 360) - 180;
          curLatRef.current = Math.max(-65, Math.min(65, curLatRef.current + velLatRef.current));
          velLonRef.current *= 0.9;
          velLatRef.current *= 0.9;
          keepGoing = true;
        } else {
          velLonRef.current = 0;
          velLatRef.current = 0;
        }
      } else {
        keepGoing = true;
      }

      paintAllCanvases(0);

      if (keepGoing) {
        rafIdRef.current = requestAnimationFrame(step);
      }
    };
    rafIdRef.current = requestAnimationFrame(step);
  }, [paintAllCanvases]);

  // Draw on mount and whenever selected location, city, spotlight, pins, or theme changes
  useEffect(() => {
    scheduleRender();
    return () => {
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = 0;
      }
    };
  }, [selectedLoc, selectedCity, pinnedSet, lightMode, spotlightOpen, scheduleRender]);

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    setPlayingId(null);
  };

  const focusCountry = (loc: ChartLocation, fullSpin = false, explicitCity?: CityPoint) => {
    stopPreview();
    const targetCity =
      explicitCity ||
      (cityFocus
        ? loc.cities.find((c) => c.name.toLowerCase() === cityFocus.toLowerCase())
        : undefined) ||
      loc.cities[0];

    setSelectedLoc(loc);
    setSelectedCity(targetCity);
    velLonRef.current = 0;
    velLatRef.current = 0;
    pinVisibleRef.current = !fullSpin;
    spinningRef.current = true;
    setSpinning(true);

    if (spotlightCloseTimerRef.current) {
      window.clearTimeout(spotlightCloseTimerRef.current);
      spotlightCloseTimerRef.current = null;
    }
    if (fullSpin) {
      setSpotlightLanded(false);
      setSpotlightOpen(true);
    }

    const baseLon = ((curLonRef.current % 360) + 540) % 360 - 180;
    curLonRef.current = baseLon;
    let delta = targetCity.lon - baseLon;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;

    // 2.5 full rotations (900 deg) on Spin Another / double-tap for dramatic cubic ease-out landing
    const extraTurns = fullSpin ? (Math.random() < 0.5 ? 720 : 1080) : 0;
    spinAnimRef.current = {
      active: true,
      startTime: performance.now(),
      durationMs: fullSpin ? 1650 : 620,
      startLon: baseLon,
      startLat: curLatRef.current,
      endLon: baseLon + delta + extraTurns,
      endLat: targetCity.lat,
      openSpotlight: fullSpin,
    };

    scheduleRender();
  };

  const spinToRandomCountry = () => {
    // Respect explicit country filter if set; otherwise use all countries (prioritizing pinned markets slightly)
    let pool: ChartLocation[];
    if (filterCountryCodes.length > 0) {
      const allowed = WORLD_LOCATIONS.filter((l) => filterCountryCodes.includes(l.code));
      const others = allowed.filter((l) => l.code !== selectedLoc.code);
      pool = others.length > 0 ? others : allowed;
    } else {
      const pinnedLocs = WORLD_LOCATIONS.filter(
        (l) => pinnedSet.has(l.code) && l.code !== selectedLoc.code
      );
      pool =
        pinnedLocs.length >= 2 && Math.random() < 0.45
          ? pinnedLocs
          : WORLD_LOCATIONS.filter((l) => l.code !== selectedLoc.code);
    }

    const chosen = pool[Math.floor(Math.random() * pool.length)] || INDIA_LOCATION;

    // Pick city inside chosen country: honor explicit cityFocus if it belongs to chosen country, else random city
    let chosenCity = chosen.cities[0];
    const matchingFocus = cityFocus
      ? chosen.cities.find((c) => c.name.toLowerCase() === cityFocus.toLowerCase())
      : undefined;
    if (matchingFocus) {
      chosenCity = matchingFocus;
    } else {
      const cityPool =
        chosen.code === selectedLoc.code && chosen.cities.length > 1
          ? chosen.cities.filter((c) => c.name !== selectedCity.name)
          : chosen.cities;
      chosenCity = cityPool[Math.floor(Math.random() * cityPool.length)] || chosen.cities[0];
    }

    focusCountry(chosen, true, chosenCity);
  };

  const toggleFilterCountry = (code: string) => {
    setFilterCountryCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    spinAnimRef.current.active = false;
    spinningRef.current = false;
    setSpinning(false);
    pinVisibleRef.current = true;
    velLonRef.current = 0;
    velLatRef.current = 0;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    scheduleRender();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;

    if (
      Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY) > 5
    ) {
      dragRef.current.moved = true;
    }

    const lonStep = -dx * 0.65;
    const latStep = dy * 0.55;
    curLonRef.current = ((curLonRef.current + lonStep + 540) % 360) - 180;
    curLatRef.current = Math.max(-65, Math.min(65, curLatRef.current + latStep));
    velLonRef.current = lonStep * 0.65;
    velLatRef.current = latStep * 0.65;
    scheduleRender();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (wasMoved) return;

    const canvas = canvasRef.current;
    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      const r = Math.min(canvas.width, canvas.height) * 0.44;

      let closest: ChartLocation | null = null;
      let closestDist = 18;
      for (const loc of WORLD_LOCATIONS) {
        const proj = projectPoint(loc.lat, loc.lon, curLatRef.current, curLonRef.current, cx, cy, r);
        if (proj.z <= 0.14) continue;
        const d = Math.hypot(px - proj.x, py - proj.y);
        if (d < closestDist) {
          closestDist = d;
          closest = loc;
        }
      }
      if (closest && closest.code !== selectedLoc.code) {
        focusCountry(closest, false);
        return;
      }
    }

    // Double-tap triggers centered zoomed spin!
    const now = Date.now();
    if (now - lastTapRef.current < 340) {
      spinToRandomCountry();
    }
    lastTapRef.current = now;
  };

  const togglePreviewSong = (song: ChartSong) => {
    if (!song.previewUrl) return;
    if (playingId === song.id) {
      stopPreview();
      return;
    }
    onPauseMainAudio();
    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
      previewAudioRef.current.onended = () => setPlayingId(null);
    }
    previewAudioRef.current.src = song.previewUrl;
    previewAudioRef.current.play().catch(() => {});
    setPlayingId(song.id);
  };

  const handleToggleTop10 = () => {
    const next = !effectiveTop10;
    setLocalTop10(next);
    onToggleTop10?.(next);
  };

  const isSelectedPinned = pinnedSet.has(selectedLoc.code);

  const quickChips = useMemo(() => {
    const filtered =
      filterCountryCodes.length > 0
        ? WORLD_LOCATIONS.filter((l) => filterCountryCodes.includes(l.code))
        : WORLD_LOCATIONS;
    const pinned = filtered.filter((l) => pinnedSet.has(l.code));
    const rest = filtered.filter((l) => !pinnedSet.has(l.code));
    return [...pinned, ...rest].slice(0, 12);
  }, [pinnedSet, filterCountryCodes]);

  return (
    <section
      data-testid="world-charts-globe"
      aria-label={`Spin the World Top ${chartLimit} Charts`}
      className="rounded-2xl p-4 sm:p-5 bg-[#111114] border border-white/[0.07]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <div>
          <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-[#C2465C]">
            INTERACTIVE 3D GLOBE • TOP {chartLimit} CHART
            {filterCountryCodes.length > 0 && ` • ${filterCountryCodes.length} FILTERED`}
          </div>
          <h2 className="font-zoned-heading text-xl sm:text-2xl text-zinc-100 mt-0.5">
            {selectedCity.name}, {selectedLoc.country}
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          {onTogglePinnedCountry && (
            <button
              type="button"
              onClick={() => onTogglePinnedCountry(selectedLoc.code)}
              aria-pressed={isSelectedPinned}
              className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-medium border inline-flex items-center gap-1 transition-colors ${
                isSelectedPinned
                  ? 'bg-[#7B1E30]/25 border-[#C2465C]/60 text-[#F4D3DA]'
                  : 'bg-[#17171B] border-white/[0.08] text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Pin size={11} />
              <span>{isSelectedPinned ? 'Pinned' : 'Pin'}</span>
            </button>
          )}
          <div className="inline-flex p-0.5 rounded-lg bg-[#17171B] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => effectiveTop10 && handleToggleTop10()}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono-num font-semibold transition-colors ${
                !effectiveTop10
                  ? 'bg-[#7B1E30] text-white z-accent-btn'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Top 5
            </button>
            <button
              type="button"
              onClick={() => !effectiveTop10 && handleToggleTop10()}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono-num font-semibold transition-colors ${
                effectiveTop10
                  ? 'bg-[#7B1E30] text-white z-accent-btn'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Top 10
            </button>
          </div>
          <button
            type="button"
            data-testid="globe-filter-btn"
            onClick={() => setFilterOpen(true)}
            aria-label="Filter globe countries and cities"
            className={`min-h-[30px] min-w-[30px] rounded-lg border flex items-center justify-center transition-colors ${
              filterCountryCodes.length > 0 || cityFocus
                ? 'bg-[#7B1E30]/25 border-[#C2465C]/60 text-[#F4D3DA]'
                : 'bg-[#17171B] border-white/[0.08] text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <MoreVertical size={14} />
          </button>
        </div>
      </div>

      {/* Quick Country Chips */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-2.5 mb-2">
        {quickChips.map((loc) => {
          const active = loc.code === selectedLoc.code;
          const pinned = pinnedSet.has(loc.code);
          return (
            <button
              key={loc.code}
              type="button"
              onClick={() => focusCountry(loc, false)}
              className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                active
                  ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                  : pinned
                  ? 'bg-[#1A1417] border-[#C2465C]/40 text-zinc-200 hover:border-[#C2465C]'
                  : 'bg-[#151519] border-white/[0.07] text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {loc.country}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[216px_1fr] gap-4 items-center">
        {/* Interactive 3D Drag-to-Rotate Matte Wireframe Globe */}
        <div className="flex flex-col items-center justify-center select-none py-1">
          <canvas
            ref={canvasRef}
            width={240}
            height={240}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`w-48 h-48 sm:w-52 sm:h-52 rounded-full cursor-grab active:cursor-grabbing touch-none ${
              lightMode ? '' : 'keep-dark'
            }`}
            aria-label={`Interactive 3D wireframe globe focused on ${selectedCity.name}, ${selectedLoc.country}. Drag to rotate or tap any country pin.`}
          />
          <p className="text-[10px] text-zinc-500 mt-1">
            Drag to rotate • Tap pin • Double-tap to spin
          </p>
          <button
            type="button"
            data-testid="globe-spin-btn"
            onClick={spinToRandomCountry}
            className="mt-2 min-h-[36px] px-4 rounded-xl bg-[#7B1E30] hover:bg-[#8E2438] text-white z-accent-btn text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <RotateCw size={13} className={spinning ? 'animate-spin' : ''} />
            <span>Spin Another</span>
          </button>
        </div>

        {/* Live Top 5 / Top 10 Chart Preview List */}
        <div className="rounded-2xl bg-[#151519] border border-white/[0.06] p-3 space-y-1.5 max-h-[340px] overflow-y-auto no-scrollbar">
          <div className="flex items-center justify-between px-1 pb-1 border-b border-white/[0.06]">
            <span className="text-xs font-semibold text-zinc-200">
              {selectedLoc.country} Top {chartLimit}
            </span>
            <span className="font-mono-num text-[10px] uppercase tracking-wider text-zinc-500">
              30s Previews
            </span>
          </div>

          {loading ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              Loading {selectedLoc.country} Top {chartLimit} charts...
            </div>
          ) : tracks.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">
              Chart previews unavailable offline. Tap Spin Another to retry.
            </div>
          ) : (
            tracks.map((song) => {
              const isPlaying = playingId === song.id;
              const saved = wishlistedIds.has(song.id);
              return (
                <div
                  key={song.id}
                  className="flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-white/[0.03] transition-colors"
                >
                  <span className="font-mono-num text-xs text-[#C2465C] w-6 text-center font-semibold shrink-0">
                    #{song.rank}
                  </span>
                  <img
                    src={song.cover}
                    alt={song.title}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-lg object-cover border border-white/[0.07] shrink-0 bg-[#1B1B20]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-sm font-medium text-zinc-100 truncate">
                      {song.title}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">{song.artist}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddWishlist(song)}
                    aria-label={
                      saved ? `Remove ${song.title} from Wishlist` : `Save ${song.title} to Wishlist`
                    }
                    className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg ${
                      saved ? 'text-[#C2465C]' : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    <StarIcon filled={saved} size={16} />
                  </button>
                  <button
                    type="button"
                    disabled={!song.previewUrl}
                    onClick={() => togglePreviewSong(song)}
                    aria-label={isPlaying ? `Pause ${song.title}` : `Preview ${song.title}`}
                    className="min-h-[34px] min-w-[34px] rounded-full bg-white/[0.08] hover:bg-[#7B1E30] disabled:opacity-35 text-white z-accent-btn flex items-center justify-center transition-colors"
                  >
                    {isPlaying ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Centered Spotlight Zoom Overlay during Spin Another / Double-Tap */}
      {spotlightOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="globe-spotlight-overlay"
            onClick={() => {
              if (spotlightCloseTimerRef.current) {
                window.clearTimeout(spotlightCloseTimerRef.current);
              }
              setSpotlightOpen(false);
              setSpotlightLanded(false);
            }}
            className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="keep-dark relative w-full max-w-sm rounded-3xl bg-[#111114] border border-white/[0.1] p-6 flex flex-col items-center text-center space-y-4"
            >
              <button
                type="button"
                onClick={() => {
                  if (spotlightCloseTimerRef.current) {
                    window.clearTimeout(spotlightCloseTimerRef.current);
                  }
                  setSpotlightOpen(false);
                  setSpotlightLanded(false);
                }}
                aria-label="Close globe spotlight"
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/[0.06] text-zinc-400 hover:text-white flex items-center justify-center"
              >
                <X size={15} />
              </button>

              <div className="font-mono-num text-[10px] uppercase tracking-[0.22em] text-[#C2465C]">
                {spotlightLanded ? 'DESTINATION LOCKED' : 'SPINNING WORLD CHARTS'}
              </div>

              <canvas
                ref={spotlightCanvasRef}
                width={360}
                height={360}
                className="w-64 h-64 sm:w-72 sm:h-72 rounded-full"
              />

              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-zinc-100">
                  <MapPin size={15} className="text-[#D93848]" />
                  <span className="font-zoned-heading text-2xl">
                    {spotlightLanded
                      ? `${selectedCity.name}, ${selectedLoc.country}`
                      : 'Finding next city...'}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  {spotlightLanded
                    ? `Loading ${selectedLoc.country} Top ${chartLimit} charts`
                    : 'Decelerating onto a filtered market'}
                </p>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Country & City Filter Sheet (⋮ menu) */}
      {filterOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] bg-black/75 flex items-end sm:items-center justify-center p-3 sm:p-4"
            onClick={() => setFilterOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Globe Country and City Filter"
              data-testid="globe-filter-dialog"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[82vh] rounded-3xl bg-[#131317] border border-white/[0.1] p-5 flex flex-col gap-4 overflow-hidden"
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-[#C2465C]">
                    GLOBE SPIN FILTER
                  </div>
                  <h3 className="font-zoned-heading text-xl text-zinc-100 mt-0.5">
                    Countries &amp; City Focus
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setFilterOpen(false)}
                  aria-label="Close filter"
                  className="w-9 h-9 rounded-full bg-white/[0.06] text-zinc-300 hover:text-white flex items-center justify-center"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto no-scrollbar space-y-4 pr-1">
                {/* City / State focus for currently selected country */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-200">
                      City / State in {selectedLoc.country}
                    </span>
                    {cityFocus && (
                      <button
                        type="button"
                        onClick={() => onSetCityFocus?.('')}
                        className="text-[11px] text-[#C2465C] hover:underline"
                      >
                        Reset to Any City
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSetCityFocus?.('')}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                        !cityFocus
                          ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                          : 'bg-[#1A1A20] border-white/[0.08] text-zinc-300 hover:text-white'
                      }`}
                    >
                      Any City (Random)
                    </button>
                    {selectedLoc.cities.map((c) => {
                      const active = cityFocus.toLowerCase() === c.name.toLowerCase();
                      return (
                        <button
                          key={c.name}
                          type="button"
                          onClick={() => {
                            onSetCityFocus?.(c.name);
                            focusCountry(selectedLoc, false, c);
                          }}
                          className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                            active
                              ? 'bg-[#7B1E30] border-[#C2465C] text-white z-accent-btn'
                              : 'bg-[#1A1A20] border-white/[0.08] text-zinc-300 hover:text-white'
                          }`}
                        >
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Multi-Country Spin Pool */}
                <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-200">
                      Countries Included in Spin ({filterCountryCodes.length === 0 ? 'All 20' : filterCountryCodes.length})
                    </span>
                    {filterCountryCodes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setFilterCountryCodes([])}
                        className="text-[11px] text-[#C2465C] hover:underline"
                      >
                        Select All
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {WORLD_LOCATIONS.map((loc) => {
                      const checked = filterCountryCodes.includes(loc.code);
                      return (
                        <button
                          key={loc.code}
                          type="button"
                          onClick={() => toggleFilterCountry(loc.code)}
                          className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs border text-left transition-colors ${
                            checked
                              ? 'bg-[#7B1E30]/25 border-[#C2465C]/60 text-white'
                              : 'bg-[#17171C] border-white/[0.06] text-zinc-300 hover:border-white/[0.15]'
                          }`}
                        >
                          <span className="truncate">{loc.country}</span>
                          {checked && <Check size={13} className="text-[#C2465C] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => {
                    setFilterOpen(false);
                    spinToRandomCountry();
                  }}
                  className="min-h-[38px] px-4 rounded-xl bg-[#7B1E30] hover:bg-[#8E2438] text-xs font-semibold text-white z-accent-btn inline-flex items-center gap-1.5"
                >
                  <RotateCw size={13} />
                  <span>Spin Filtered</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFilterOpen(false)}
                  className="min-h-[38px] px-4 rounded-xl bg-[#1C1C22] border border-white/[0.08] text-xs text-zinc-200"
                >
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
};
