import fs from 'node:fs';
import path from 'node:path';

const LEGACY_DEFAULT_HERO_IMAGE_URL = '/src/assets/images/hero_mojo_desk_1796273961303.jpg';
export const DEFAULT_HERO_IMAGE_URL = '/assets/aistudio/PHOTO-2026-12-03-09-52-05_8f19312b.jpg';

export interface SiteSettings {
  heroImageUrl: string;
  demosPermanentlyDeleted: boolean;
  visitCount: number;
  ratingSum: number;
  ratingCount: number;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SETTINGS_FILE = path.resolve(DATA_DIR, 'settings.json');

let settingsCache: SiteSettings | null = null;

function persistSettings(settings: SiteSettings): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${SETTINGS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(settings, null, 2), 'utf8');
  fs.renameSync(tmpFile, SETTINGS_FILE);
}

function toSafeNonNegativeInt(val: unknown): number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
}

function ensureSettingsLoaded(): SiteSettings {
  if (settingsCache) return settingsCache;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(SETTINGS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) as Partial<SiteSettings>;
      const rawHero = typeof parsed.heroImageUrl === 'string' ? parsed.heroImageUrl.trim() : '';
      const migratedHero =
        !rawHero || rawHero === LEGACY_DEFAULT_HERO_IMAGE_URL ? DEFAULT_HERO_IMAGE_URL : rawHero;
      settingsCache = {
        heroImageUrl: migratedHero,
        demosPermanentlyDeleted: parsed.demosPermanentlyDeleted === true,
        visitCount: toSafeNonNegativeInt(parsed.visitCount),
        ratingSum: toSafeNonNegativeInt(parsed.ratingSum),
        ratingCount: toSafeNonNegativeInt(parsed.ratingCount),
        updatedAt:
          typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
      if (rawHero === LEGACY_DEFAULT_HERO_IMAGE_URL) {
        persistSettings(settingsCache);
      }
      return settingsCache;
    }
  } catch (err) {
    console.error('Failed to load site settings:', err);
  }

  settingsCache = {
    heroImageUrl: DEFAULT_HERO_IMAGE_URL,
    demosPermanentlyDeleted: false,
    visitCount: 0,
    ratingSum: 0,
    ratingCount: 0,
    updatedAt: new Date().toISOString(),
  };
  return settingsCache;
}

function computeRatingAverage(sum: number, count: number): number {
  if (count <= 0) return 0;
  return Math.round((sum / count) * 10) / 10;
}

export function getPublicSiteSettings(): {
  heroImageUrl: string;
  isDefaultHeroImage: boolean;
  demosPermanentlyDeleted: boolean;
  visitCount: number;
  ratingCount: number;
  ratingAverage: number;
} {
  const s = ensureSettingsLoaded();
  return {
    heroImageUrl: s.heroImageUrl,
    isDefaultHeroImage: s.heroImageUrl === DEFAULT_HERO_IMAGE_URL,
    demosPermanentlyDeleted: s.demosPermanentlyDeleted,
    visitCount: s.visitCount,
    ratingCount: s.ratingCount,
    ratingAverage: computeRatingAverage(s.ratingSum, s.ratingCount),
  };
}

export function isDemosPermanentlyDeleted(): boolean {
  return ensureSettingsLoaded().demosPermanentlyDeleted;
}

export function setHeroImageUrl(imageUrl: string | null): SiteSettings {
  const s = ensureSettingsLoaded();
  s.heroImageUrl = imageUrl && imageUrl.trim() ? imageUrl.trim() : DEFAULT_HERO_IMAGE_URL;
  s.updatedAt = new Date().toISOString();
  persistSettings(s);
  return { ...s };
}

export function setDemosPermanentlyDeleted(deleted: boolean): SiteSettings {
  const s = ensureSettingsLoaded();
  s.demosPermanentlyDeleted = deleted;
  s.updatedAt = new Date().toISOString();
  persistSettings(s);
  return { ...s };
}

export function incrementVisitCount(): { visitCount: number } {
  const s = ensureSettingsLoaded();
  s.visitCount += 1;
  s.updatedAt = new Date().toISOString();
  persistSettings(s);
  return { visitCount: s.visitCount };
}

export function recordStarRating(stars: number): {
  ratingCount: number;
  ratingAverage: number;
} {
  const s = ensureSettingsLoaded();
  s.ratingSum += stars;
  s.ratingCount += 1;
  s.updatedAt = new Date().toISOString();
  persistSettings(s);
  return {
    ratingCount: s.ratingCount,
    ratingAverage: computeRatingAverage(s.ratingSum, s.ratingCount),
  };
}
