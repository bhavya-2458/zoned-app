import React, { useEffect, useMemo, useState } from 'react';
import { Check, Film, Loader2, Music2, Plus, Search, User as UserIcon, X } from 'lucide-react';
import { ZonedLogo } from './Icons';
import { safeFetchApiJson } from '../services/dataProvider';

export interface StructuredTastePayload {
  languages: string[];
  genres: string[];
  peopleOrArtists: string[];
  titles?: string[];
}

interface OnboardingModalProps {
  kind: 'music' | 'video';
  initialSelected: string[];
  initialStructured?: StructuredTastePayload;
  onSave: (selected: string[], structured: StructuredTastePayload) => void;
  onSkip: () => void;
}

type TasteTab = 'languages' | 'genres' | 'people' | 'titles';

interface TasteChipItem {
  name: string;
  sub?: string;
}

interface TasteSearchHit {
  id: string;
  name: string;
  subtitle: string;
  image: string;
}

const MUSIC_TABS: Record<'languages' | 'genres' | 'people', { label: string; placeholder: string; items: TasteChipItem[] }> = {
  languages: {
    label: 'Languages',
    placeholder: 'Add another language (e.g., Tamil, Spanish)...',
    items: [
      { name: 'English' },
      { name: 'Hindi' },
      { name: 'Punjabi' },
      { name: 'Gujarati' },
      { name: 'Marathi' },
      { name: 'Tamil' },
      { name: 'Telugu' },
      { name: 'Malayalam' },
      { name: 'Japanese' },
      { name: 'Korean' },
      { name: 'Spanish' },
      { name: 'French' },
      { name: 'Instrumental' },
    ],
  },
  genres: {
    label: 'Genres',
    placeholder: 'Add a genre (e.g., Shoegaze, Qawwali)...',
    items: [
      { name: 'Bollywood' },
      { name: 'Indie' },
      { name: 'Anime / J-Pop' },
      { name: 'K-Pop' },
      { name: 'Lo-Fi / Chill' },
      { name: 'Phonk / Gym' },
      { name: 'Rock' },
      { name: 'Hip-Hop / Rap' },
      { name: 'R&B / Soul' },
      { name: 'Synthwave' },
      { name: 'Sufi / Acoustic' },
      { name: 'Classical' },
      { name: 'Electronic' },
      { name: 'Pop' },
    ],
  },
  people: {
    label: 'Artists',
    placeholder: 'Search & add any artist online...',
    items: [
      { name: 'Arijit Singh', sub: 'Tum Hi Ho • Kesariya • Channa Mereya' },
      { name: 'A.R. Rahman', sub: 'Kun Faya Kun • Agar Tum Saath Ho • Jai Ho' },
      { name: 'Pritam', sub: 'Subhanallah • Shayad • Ilahi' },
      { name: 'Shreya Ghoshal', sub: 'Deewani Mastani • Sunn Raha Hai • Teri Ore' },
      { name: 'The Weeknd', sub: 'Blinding Lights • Starboy • Save Your Tears' },
      { name: 'Taylor Swift', sub: 'Cruel Summer • Anti-Hero • Blank Space' },
      { name: 'The Smiths', sub: 'There Is a Light • Heaven Knows • This Charming Man' },
      { name: 'Arctic Monkeys', sub: 'Do I Wanna Know? • 505 • R U Mine?' },
      { name: 'YOASOBI', sub: 'Idol • Yoru ni Kakeru • Gunjou' },
      { name: 'Kenshi Yonezu', sub: 'Lemon • Kick Back • Peace Sign' },
      { name: 'BTS', sub: 'Dynamite • Spring Day • Butter' },
      { name: 'Diljit Dosanjh', sub: 'Lover • G.O.A.T. • Born to Shine' },
      { name: 'Aditya Gadhvi', sub: 'Khalasi • Rang Bhini Radha • Sapna Vinani Raat' },
      { name: 'Anuv Jain', sub: 'Baarishein • Husn • Gul' },
      { name: 'Coldplay', sub: 'Yellow • Fix You • Viva La Vida' },
      { name: 'Lana Del Rey', sub: 'Summertime Sadness • Young and Beautiful • Video Games' },
      { name: 'Billie Eilish', sub: 'Birds of a Feather • Bad Guy • Lovely' },
      { name: 'Karan Aujla', sub: 'Softly • Tauba Tauba • Admiring You' },
    ],
  },
};

const VIDEO_TABS: Record<TasteTab, { label: string; placeholder: string; items: TasteChipItem[] }> = {
  languages: {
    label: 'Languages',
    placeholder: 'Add a cinema language (e.g., Malayalam, French)...',
    items: [
      { name: 'English' },
      { name: 'Hindi' },
      { name: 'Gujarati' },
      { name: 'Tamil' },
      { name: 'Telugu' },
      { name: 'Malayalam' },
      { name: 'Marathi' },
      { name: 'Japanese' },
      { name: 'Korean' },
      { name: 'Spanish' },
      { name: 'German' },
      { name: 'French' },
    ],
  },
  genres: {
    label: 'Genres',
    placeholder: 'Add a genre (e.g., Neo-Noir, Cyberpunk)...',
    items: [
      { name: 'Sci-Fi' },
      { name: 'Thriller' },
      { name: 'Drama' },
      { name: 'Action' },
      { name: 'Crime' },
      { name: 'Mystery' },
      { name: 'Romance' },
      { name: 'Comedy' },
      { name: 'Horror' },
      { name: 'Documentary' },
      { name: 'Slice of Life' },
      { name: 'Anime' },
      { name: 'Indian Cinema' },
      { name: 'Historical' },
    ],
  },
  people: {
    label: 'Actors / Directors',
    placeholder: 'Search & add an actor or director...',
    items: [
      { name: 'Christopher Nolan', sub: 'Director • Interstellar, Inception' },
      { name: 'Denis Villeneuve', sub: 'Director • Dune, Arrival' },
      { name: 'S.S. Rajamouli', sub: 'Director • RRR, Baahubali' },
      { name: 'Makoto Shinkai', sub: 'Director • Your Name, Suzume' },
      { name: 'Hayao Miyazaki', sub: 'Director • Spirited Away, Howl' },
      { name: 'Bong Joon-ho', sub: 'Director • Parasite, Memories of Murder' },
      { name: 'Cillian Murphy', sub: 'Actor • Oppenheimer, Peaky Blinders' },
      { name: 'Vicky Kaushal', sub: 'Actor • Masaan, Sardar Udham' },
      { name: 'Irrfan Khan', sub: 'Actor • The Lunchbox, Paan Singh Tomar' },
      { name: 'Shah Rukh Khan', sub: 'Actor • Swades, Chak De! India' },
      { name: 'Martin Scorsese', sub: 'Director • Goodfellas, Taxi Driver' },
      { name: 'Quentin Tarantino', sub: 'Director • Pulp Fiction, Inglourious Basterds' },
      { name: 'Pedro Pascal', sub: 'Actor • The Last of Us, Narcos' },
      { name: 'Florence Pugh', sub: 'Actor • Dune: Part Two, Midsommar' },
    ],
  },
  titles: {
    label: 'Movies / Series',
    placeholder: 'Search & add a movie or series...',
    items: [
      { name: 'Interstellar', sub: 'Movie • Sci-Fi' },
      { name: 'Dune', sub: 'Movie • Sci-Fi' },
      { name: 'Oppenheimer', sub: 'Movie • Drama' },
      { name: 'Severance', sub: 'Series • Sci-Fi Thriller' },
      { name: 'Breaking Bad', sub: 'Series • Crime Drama' },
      { name: 'Dark', sub: 'Series • Mystery Sci-Fi' },
      { name: 'Panchayat', sub: 'Series • Slice of Life' },
      { name: 'Attack on Titan', sub: 'Anime • Action Mystery' },
      { name: 'Frieren', sub: 'Anime • Fantasy' },
      { name: 'Shogun', sub: 'Series • Historical Drama' },
      { name: 'Laapataa Ladies', sub: 'Movie • Comedy Drama' },
      { name: 'Spider-Verse', sub: 'Movie • Animation' },
      { name: 'Parasite', sub: 'Movie • Thriller' },
      { name: 'Spirited Away', sub: 'Anime • Fantasy' },
      { name: '3 Idiots', sub: 'Movie • Drama Comedy' },
      { name: 'The Bear', sub: 'Series • Drama' },
    ],
  },
};

const MIN_PER_TAB = 3;

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  kind,
  initialSelected,
  initialStructured,
  onSave,
  onSkip,
}) => {
  const isVideo = kind === 'video';
  const requiredTabs: TasteTab[] = isVideo
    ? ['languages', 'genres', 'people', 'titles']
    : ['languages', 'genres', 'people'];

  const getTabMeta = (tab: TasteTab) => {
    if (isVideo) return VIDEO_TABS[tab];
    return MUSIC_TABS[tab === 'titles' ? 'people' : tab];
  };

  const initialBuckets = useMemo<{
    languages: string[];
    genres: string[];
    peopleOrArtists: string[];
    titles: string[];
  }>(() => {
    const langMeta = isVideo ? VIDEO_TABS.languages : MUSIC_TABS.languages;
    const genreMeta = isVideo ? VIDEO_TABS.genres : MUSIC_TABS.genres;
    const titleMeta = VIDEO_TABS.titles;

    if (
      initialStructured &&
      (initialStructured.languages.length ||
        initialStructured.genres.length ||
        initialStructured.peopleOrArtists.length ||
        (initialStructured.titles?.length ?? 0))
    ) {
      // If upgrading from 3-tab Video taste where titles were inside peopleOrArtists, split them cleanly
      const knownTitles = new Set(titleMeta.items.map((x) => x.name.toLowerCase()));
      const rawPeople = [...initialStructured.peopleOrArtists];
      const existingTitles = [...(initialStructured.titles || [])];
      const cleanedPeople: string[] = [];
      for (const p of rawPeople) {
        if (isVideo && knownTitles.has(p.toLowerCase())) {
          if (!existingTitles.includes(p)) existingTitles.push(p);
        } else {
          cleanedPeople.push(p);
        }
      }
      return {
        languages: [...initialStructured.languages],
        genres: [...initialStructured.genres],
        peopleOrArtists: cleanedPeople,
        titles: existingTitles,
      };
    }

    const langSet = new Set(langMeta.items.map((x) => x.name.toLowerCase()));
    const genreSet = new Set(genreMeta.items.map((x) => x.name.toLowerCase()));
    const titleSet = new Set(titleMeta.items.map((x) => x.name.toLowerCase()));
    const languages: string[] = [];
    const genres: string[] = [];
    const peopleOrArtists: string[] = [];
    const titles: string[] = [];

    for (const item of initialSelected) {
      const low = item.toLowerCase();
      if (langSet.has(low)) languages.push(item);
      else if (genreSet.has(low)) genres.push(item);
      else if (isVideo && titleSet.has(low)) titles.push(item);
      else peopleOrArtists.push(item);
    }
    return { languages, genres, peopleOrArtists, titles };
  }, [initialSelected, initialStructured, isVideo]);

  const [activeTab, setActiveTab] = useState<TasteTab>('languages');
  const [languages, setLanguages] = useState<string[]>(initialBuckets.languages);
  const [genres, setGenres] = useState<string[]>(initialBuckets.genres);
  const [peopleOrArtists, setPeopleOrArtists] = useState<string[]>(initialBuckets.peopleOrArtists);
  const [titles, setTitles] = useState<string[]>(initialBuckets.titles);
  const [customInput, setCustomInput] = useState('');
  const [customThumbs, setCustomThumbs] = useState<Record<string, string>>({});

  // Live debounced autocomplete state for Artists / Actors & Directors / Movies & Series
  const [searchResults, setSearchResults] = useState<TasteSearchHit[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);

  const supportsLiveSearch = activeTab === 'people' || activeTab === 'titles';

  useEffect(() => {
    const q = customInput.trim();
    if (!supportsLiveSearch || q.length < 2) {
      setSearchResults([]);
      setSearchBusy(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchBusy(true);
      try {
        const apiKind =
          !isVideo ? 'artist' : activeTab === 'titles' ? 'titles' : 'people';
        const data = await safeFetchApiJson<{ results?: TasteSearchHit[] }>(
          `/api/taste/search?mode=${encodeURIComponent(kind)}&kind=${encodeURIComponent(apiKind)}&q=${encodeURIComponent(q)}`
        );
        if (!cancelled) {
          setSearchResults(data?.results || []);
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearchBusy(false);
      }
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [customInput, supportsLiveSearch, activeTab, isVideo, kind]);

  const getList = (tab: TasteTab) => {
    if (tab === 'languages') return languages;
    if (tab === 'genres') return genres;
    if (tab === 'titles') return titles;
    return peopleOrArtists;
  };

  const setList = (tab: TasteTab, updater: (prev: string[]) => string[]) => {
    if (tab === 'languages') setLanguages(updater);
    else if (tab === 'genres') setGenres(updater);
    else if (tab === 'titles') setTitles(updater);
    else setPeopleOrArtists(updater);
  };

  const toggle = (tab: TasteTab, item: string) => {
    setList(tab, (prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const addItemName = (name: string, thumb?: string) => {
    const val = name.trim();
    if (!val) return;
    setList(activeTab, (prev) =>
      prev.some((x) => x.toLowerCase() === val.toLowerCase()) ? prev : [...prev, val]
    );
    if (thumb) {
      setCustomThumbs((prev) => ({ ...prev, [val]: thumb }));
    }
    setCustomInput('');
    setSearchResults([]);
  };

  const activeMeta = getTabMeta(activeTab);

  const activeItems = useMemo<TasteChipItem[]>(() => {
    const base = activeMeta.items;
    const baseNames = new Set(base.map((b) => b.name.toLowerCase()));
    const chosen = getList(activeTab);
    const customExtras: TasteChipItem[] = chosen
      .filter((c) => !baseNames.has(c.toLowerCase()))
      .map((c) => ({ name: c }));
    return [...base, ...customExtras];
  }, [activeTab, activeMeta, languages, genres, peopleOrArtists, titles]);

  const allTabsSatisfied = requiredTabs.every((tab) => getList(tab).length >= MIN_PER_TAB);
  const missingTabs = requiredTabs.filter((tab) => getList(tab).length < MIN_PER_TAB);

  const totalCount =
    languages.length + genres.length + peopleOrArtists.length + (isVideo ? titles.length : 0);

  const handleSave = () => {
    if (!allTabsSatisfied) return;
    const merged = Array.from(
      new Set([
        ...languages,
        ...genres,
        ...peopleOrArtists,
        ...(isVideo ? titles : []),
      ])
    );
    onSave(merged, {
      languages,
      genres,
      peopleOrArtists,
      ...(isVideo ? { titles } : {}),
    });
  };

  const handleSkip = () => {
    if (!allTabsSatisfied) return;
    onSkip();
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      data-testid="taste-onboarding-modal"
      aria-label={isVideo ? 'Personal Video Taste Setup' : 'Personal Music Taste Setup'}
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-3xl bg-[#0F0F13] border border-[rgba(255,255,255,0.09)] overflow-hidden">
        {/* Header */}
        <div className="p-5 sm:p-6 pb-4 flex items-start justify-between gap-3 border-b border-[rgba(255,255,255,0.07)]">
          <div className="flex items-center gap-3">
            <ZonedLogo size={38} mode={kind} />
            <div>
              <p
                className={`text-[11px] uppercase tracking-[0.18em] font-semibold ${
                  isVideo ? 'text-[#B86B89]' : 'text-[#C2465C]'
                }`}
              >
                Personalize Zoned {isVideo ? 'Video' : 'Music'}
              </p>
              <h2 className="zoned-heading text-2xl text-white mt-0.5">
                {isVideo ? 'Build your Cinema Taste Profile' : 'Build your Music Taste Profile'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            disabled={!allTabsSatisfied}
            onClick={handleSkip}
            aria-label="Close taste onboarding"
            className="w-8 h-8 rounded-full bg-[#19191F] flex items-center justify-center text-zinc-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Tab (Audio) / 4-Tab (Video) Segmented Bar with Live X/3 Counters */}
        <div
          className="px-5 sm:px-6 pt-3.5 pb-3 border-b border-[rgba(255,255,255,0.06)] bg-[#121216]"
          role="tablist"
          aria-label="Taste profile categories"
        >
          <div className={`grid gap-2 ${isVideo ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
            {requiredTabs.map((tabKey) => {
              const count = getList(tabKey).length;
              const satisfied = count >= MIN_PER_TAB;
              const isActive = activeTab === tabKey;
              return (
                <button
                  key={tabKey}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`taste-tab-${tabKey}`}
                  onClick={() => {
                    setActiveTab(tabKey);
                    setCustomInput('');
                    setSearchResults([]);
                  }}
                  className={`py-2 px-2.5 rounded-xl text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 ${
                    isActive
                      ? isVideo
                        ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                        : 'bg-[#7B1E30] border-[#C2465C]/60 text-white z-accent-btn'
                      : 'bg-[#17171C] border-white/[0.07] text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <span className="truncate">{getTabMeta(tabKey).label}</span>
                  <span
                    className={`font-mono-num text-[10px] px-1.5 py-0.5 rounded-md shrink-0 ${
                      satisfied
                        ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/30'
                        : 'bg-black/35 text-zinc-300'
                    }`}
                  >
                    {count}/{MIN_PER_TAB}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Tab Chips + Live Autocomplete Adder */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          <div className="relative">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                {supportsLiveSearch && (
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none"
                  />
                )}
                <input
                  type="text"
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addItemName(customInput);
                    }
                  }}
                  placeholder={activeMeta.placeholder}
                  aria-label={`Add custom ${activeMeta.label}`}
                  className={`w-full ${
                    supportsLiveSearch ? 'pl-8 pr-8' : 'px-3.5'
                  } py-2.5 rounded-xl bg-[#16161B] border border-white/[0.09] text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-[#C2465C]`}
                />
                {searchBusy && (
                  <Loader2
                    size={13}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 animate-spin"
                  />
                )}
              </div>
              <button
                type="button"
                onClick={() => addItemName(customInput)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold text-white z-accent-btn inline-flex items-center gap-1 shrink-0 ${
                  isVideo ? 'bg-[#6E354B] hover:bg-[#82415A]' : 'bg-[#7B1E30] hover:bg-[#93263B]'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>

            {/* Live Autocomplete Dropdown with Thumbnails */}
            {supportsLiveSearch && customInput.trim().length >= 2 && (searchResults.length > 0 || searchBusy) && (
              <div
                data-testid="taste-search-dropdown"
                className="mt-1.5 rounded-2xl bg-[#15151A] border border-white/[0.1] overflow-hidden shadow-xl max-h-56 overflow-y-auto no-scrollbar"
              >
                {searchBusy && searchResults.length === 0 ? (
                  <div className="px-3.5 py-3 text-xs text-zinc-400 flex items-center gap-2">
                    <Loader2 size={13} className="animate-spin" />
                    <span>Searching live catalog...</span>
                  </div>
                ) : (
                  searchResults.map((hit) => {
                    const alreadyPicked = getList(activeTab).some(
                      (x) => x.toLowerCase() === hit.name.toLowerCase()
                    );
                    return (
                      <button
                        key={hit.id}
                        type="button"
                        onClick={() => addItemName(hit.name, hit.image)}
                        className="w-full flex items-center gap-3 px-3 py-2 hover:bg-white/[0.06] border-b border-white/[0.04] last:border-b-0 text-left transition-colors"
                      >
                        {hit.image ? (
                          <img
                            src={hit.image}
                            alt={hit.name}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-lg object-cover shrink-0 bg-[#1D1D24] border border-white/[0.08]"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-[#1D1D24] border border-white/[0.08] flex items-center justify-center text-zinc-400 shrink-0">
                            {!isVideo ? (
                              <Music2 size={14} />
                            ) : activeTab === 'titles' ? (
                              <Film size={14} />
                            ) : (
                              <UserIcon size={14} />
                            )}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-zinc-100 truncate">
                            {hit.name}
                          </div>
                          {hit.subtitle && (
                            <div className="text-[11px] text-zinc-400 truncate">
                              {hit.subtitle}
                            </div>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-[#C2465C] shrink-0">
                          {alreadyPicked ? 'Added' : '+ Pick'}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Rich Artist / Person / Title Cards vs Compact Chips for Languages/Genres */}
          {activeTab === 'people' || activeTab === 'titles' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {activeItems.map((opt) => {
                const active = getList(activeTab).includes(opt.name);
                const thumb = customThumbs[opt.name];
                return (
                  <button
                    key={opt.name}
                    type="button"
                    onClick={() => toggle(activeTab, opt.name)}
                    aria-pressed={active}
                    className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl border text-left transition-colors ${
                      active
                        ? isVideo
                          ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                          : 'bg-[#7B1E30] border-[#C2465C]/60 text-white z-accent-btn'
                        : 'bg-[#16161B] border-[rgba(255,255,255,0.08)] text-zinc-200 hover:border-white/[0.18]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {thumb && (
                        <img
                          src={thumb}
                          alt={opt.name}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-lg object-cover shrink-0 border border-white/10"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{opt.name}</div>
                        {opt.sub && (
                          <div
                            className={`text-[10px] truncate mt-0.5 ${
                              active ? 'text-white/80' : 'text-zinc-400'
                            }`}
                          >
                            {opt.sub}
                          </div>
                        )}
                      </div>
                    </div>
                    {active && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {activeItems.map((opt) => {
                const active = getList(activeTab).includes(opt.name);
                return (
                  <button
                    key={opt.name}
                    type="button"
                    onClick={() => toggle(activeTab, opt.name)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-medium transition-colors ${
                      active
                        ? isVideo
                          ? 'bg-[#6E354B] border-[#B86B89]/60 text-white z-accent-btn'
                          : 'bg-[#7B1E30] border-[#C2465C]/60 text-white z-accent-btn'
                        : 'bg-[#16161B] border-[rgba(255,255,255,0.08)] text-zinc-300 hover:text-white'
                    }`}
                  >
                    <span>{opt.name}</span>
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer with Strict >= 3 Per Tab Lock Gate */}
        <div className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[rgba(255,255,255,0.07)]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={!allTabsSatisfied}
              onClick={handleSkip}
              data-testid="taste-skip-btn"
              className="px-3.5 py-2 rounded-xl text-xs text-zinc-400 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed"
            >
              Skip for now
            </button>
            {!allTabsSatisfied && (
              <span className="text-[11px] text-zinc-400">
                Pick ≥{MIN_PER_TAB} in {missingTabs.map((t) => getTabMeta(t).label).join(', ')}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={!allTabsSatisfied}
            onClick={handleSave}
            data-testid="taste-save-btn"
            className={`px-5 py-2.5 rounded-xl text-xs font-semibold text-white z-accent-btn disabled:opacity-35 disabled:cursor-not-allowed ${
              isVideo ? 'bg-[#6E354B] hover:bg-[#82415A]' : 'bg-[#7B1E30] hover:bg-[#93263B]'
            }`}
          >
            Save Taste Profile ({totalCount})
          </button>
        </div>
      </div>
    </div>
  );
};
