import { PropertyListing } from '../types/marketplace';
import { JobListing } from '../types/jobs';

const INTERESTS_STORAGE_KEY = 'setlla_user_interests_v1';

export interface UserInterestsProfile {
  cities: Record<string, number>;
  propertyTypes: Record<string, number>;
  keywords: Record<string, number>;
  jobCategories: Record<string, number>;
  jobRoleTypes: Record<string, number>;
  maxRent?: number;
  updatedAt: string;
}

export interface CompactPushInterests {
  cities: string[];
  propertyTypes: string[];
  keywords: string[];
  jobCategories: string[];
  maxRent?: number;
}

function emptyInterests(): UserInterestsProfile {
  return {
    cities: {},
    propertyTypes: {},
    keywords: {},
    jobCategories: {},
    jobRoleTypes: {},
    updatedAt: new Date().toISOString(),
  };
}

export function getUserInterests(): UserInterestsProfile {
  if (typeof window === 'undefined') return emptyInterests();
  try {
    const raw = localStorage.getItem(INTERESTS_STORAGE_KEY);
    if (!raw) return emptyInterests();
    const parsed = JSON.parse(raw);
    return {
      cities: parsed.cities && typeof parsed.cities === 'object' ? parsed.cities : {},
      propertyTypes: parsed.propertyTypes && typeof parsed.propertyTypes === 'object' ? parsed.propertyTypes : {},
      keywords: parsed.keywords && typeof parsed.keywords === 'object' ? parsed.keywords : {},
      jobCategories: parsed.jobCategories && typeof parsed.jobCategories === 'object' ? parsed.jobCategories : {},
      jobRoleTypes: parsed.jobRoleTypes && typeof parsed.jobRoleTypes === 'object' ? parsed.jobRoleTypes : {},
      maxRent: typeof parsed.maxRent === 'number' && parsed.maxRent > 0 ? parsed.maxRent : undefined,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return emptyInterests();
  }
}

function saveUserInterests(profile: UserInterestsProfile): void {
  if (typeof window === 'undefined') return;
  try {
    profile.updatedAt = new Date().toISOString();
    localStorage.setItem(INTERESTS_STORAGE_KEY, JSON.stringify(profile));
  } catch {}
}

function incrementMap(map: Record<string, number>, key?: string, weight: number = 1, maxEntries: number = 15): void {
  const clean = String(key || '').trim();
  if (!clean) return;
  const existingKey = Object.keys(map).find((k) => k.toLowerCase() === clean.toLowerCase()) || clean;
  map[existingKey] = (map[existingKey] || 0) + weight;

  const entries = Object.entries(map);
  if (entries.length > maxEntries) {
    entries
      .sort((a, b) => b[1] - a[1])
      .slice(maxEntries)
      .forEach(([k]) => delete map[k]);
  }
}

function topKeys(map: Record<string, number>, limit: number = 5): string[] {
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([k]) => k);
}

export function recordSearchEngagement(params: {
  city?: string;
  propertyType?: string;
  query?: string;
  maxRent?: number;
}): void {
  const profile = getUserInterests();
  let changed = false;

  if (params.city && params.city !== 'All Delta Cities' && params.city !== 'All Cities') {
    incrementMap(profile.cities, params.city, 1);
    changed = true;
  }
  if (params.propertyType && params.propertyType !== 'All Property Types') {
    incrementMap(profile.propertyTypes, params.propertyType, 1);
    changed = true;
  }
  if (params.query && params.query.trim().length >= 3) {
    incrementMap(profile.keywords, params.query.trim(), 1);
    changed = true;
  }
  if (typeof params.maxRent === 'number' && params.maxRent > 0) {
    profile.maxRent = params.maxRent;
    changed = true;
  }

  if (changed) saveUserInterests(profile);
}

export function recordListingEngagement(listing: Partial<PropertyListing>): void {
  if (!listing) return;
  const profile = getUserInterests();
  if (listing.city) incrementMap(profile.cities, listing.city, 2);
  if (listing.neighborhood) incrementMap(profile.keywords, listing.neighborhood, 2);
  if (listing.propertyType) incrementMap(profile.propertyTypes, listing.propertyType, 2);
  saveUserInterests(profile);
}

export function recordJobEngagement(params: {
  job?: Partial<JobListing>;
  city?: string;
  roleType?: string;
  query?: string;
}): void {
  const profile = getUserInterests();
  let changed = false;

  if (params.job) {
    if (params.job.city) {
      incrementMap(profile.cities, params.job.city, 2);
      changed = true;
    }
    if (params.job.category) {
      incrementMap(profile.jobCategories, params.job.category, 2);
      changed = true;
    }
    if (params.job.roleType) {
      incrementMap(profile.jobRoleTypes, params.job.roleType, 2);
      changed = true;
    }
  }
  if (params.city && params.city !== 'All Delta Cities' && params.city !== 'All Cities') {
    incrementMap(profile.cities, params.city, 1);
    changed = true;
  }
  if (params.roleType && params.roleType !== 'All Types') {
    incrementMap(profile.jobRoleTypes, params.roleType, 1);
    changed = true;
  }
  if (params.query && params.query.trim().length >= 3) {
    incrementMap(profile.keywords, params.query.trim(), 1);
    changed = true;
  }

  if (changed) saveUserInterests(profile);
}

export function getCompactPushInterests(): CompactPushInterests {
  const profile = getUserInterests();
  return {
    cities: topKeys(profile.cities, 6),
    propertyTypes: topKeys(profile.propertyTypes, 5),
    keywords: topKeys(profile.keywords, 6),
    jobCategories: topKeys(profile.jobCategories, 5),
    maxRent: profile.maxRent,
  };
}

export function matchesListingInterests(
  listing: {
    city?: string;
    neighborhood?: string;
    propertyType?: string;
    title?: string;
    description?: string;
    fees?: { baseRent?: number };
  },
  profile: UserInterestsProfile = getUserInterests()
): { matched: boolean; reason?: string; score: number } {
  const cities = topKeys(profile.cities, 8);
  const types = topKeys(profile.propertyTypes, 6);
  const keywords = topKeys(profile.keywords, 8);

  if (cities.length === 0 && types.length === 0 && keywords.length === 0) {
    return { matched: false, score: 0 };
  }

  let score = 0;
  const reasons: string[] = [];

  const listingCity = (listing.city || '').toLowerCase();
  const listingNeighborhood = (listing.neighborhood || '').toLowerCase();
  const listingType = (listing.propertyType || '').toLowerCase();
  const searchable = `${listing.title || ''} ${listing.neighborhood || ''} ${listing.city || ''} ${listing.description || ''}`.toLowerCase();

  const matchedCity = cities.find(
    (c) => listingCity.includes(c.toLowerCase()) || listingNeighborhood.includes(c.toLowerCase())
  );
  if (matchedCity) {
    score += 2;
    reasons.push(`your searches in ${matchedCity}`);
  }

  const matchedType = types.find((t) => listingType === t.toLowerCase());
  if (matchedType) {
    score += 2;
    reasons.push(matchedType);
  }

  const matchedKw = keywords.find((kw) => searchable.includes(kw.toLowerCase()));
  if (matchedKw) {
    score += 1;
    if (!matchedCity) reasons.push(`"${matchedKw}"`);
  }

  const baseRent = listing.fees?.baseRent || 0;
  if (profile.maxRent && baseRent > 0 && baseRent > profile.maxRent) {
    return { matched: false, score: 0 };
  }

  return {
    matched: score > 0,
    reason: reasons.length > 0 ? `Matches ${reasons.slice(0, 2).join(' • ')}` : undefined,
    score,
  };
}

export function matchesJobInterests(
  job: {
    city?: string;
    category?: string;
    roleType?: string;
    title?: string;
    summary?: string;
  },
  profile: UserInterestsProfile = getUserInterests()
): { matched: boolean; reason?: string; score: number } {
  const cities = topKeys(profile.cities, 8);
  const categories = topKeys(profile.jobCategories, 6);
  const roleTypes = topKeys(profile.jobRoleTypes, 5);
  const keywords = topKeys(profile.keywords, 8);

  if (cities.length === 0 && categories.length === 0 && roleTypes.length === 0 && keywords.length === 0) {
    return { matched: false, score: 0 };
  }

  let score = 0;
  const reasons: string[] = [];

  const jobCity = (job.city || '').toLowerCase();
  const jobCat = (job.category || '').toLowerCase();
  const jobRole = (job.roleType || '').toLowerCase();
  const searchable = `${job.title || ''} ${job.category || ''} ${job.city || ''} ${job.summary || ''}`.toLowerCase();

  const matchedCity = cities.find((c) => jobCity.includes(c.toLowerCase()));
  if (matchedCity) {
    score += 2;
    reasons.push(`your searches in ${matchedCity}`);
  }

  const matchedCat = categories.find((c) => jobCat === c.toLowerCase());
  if (matchedCat) {
    score += 2;
    reasons.push(matchedCat);
  }

  const matchedRole = roleTypes.find((r) => jobRole === r.toLowerCase());
  if (matchedRole) {
    score += 1;
  }

  const matchedKw = keywords.find((kw) => searchable.includes(kw.toLowerCase()));
  if (matchedKw) {
    score += 1;
    if (!matchedCity) reasons.push(`"${matchedKw}"`);
  }

  return {
    matched: score > 0,
    reason: reasons.length > 0 ? `Matches ${reasons.slice(0, 2).join(' • ')}` : undefined,
    score,
  };
}
