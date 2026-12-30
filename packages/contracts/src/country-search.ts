import { COUNTRY_CODES, countryName, type CountryCode } from './countries.js';
import { shopSearchKey } from './shop-search-key.js';

// Step 46: the shop's search finds a product by its country ("indian", "ভারত", "thai"). Used by the
// API and the shop's mock, so both find the same. Apart from countries.ts: the browser needs a
// country's name, never this.

// How people say where a thing is from, for the countries Bangladesh's shops buy from. Intl has the
// countries' names only
const ALSO: Partial<Record<CountryCode, readonly string[]>> = {
  AE: ['uae', 'dubai', 'emirati', 'দুবাই'],
  AU: ['australian'],
  BD: ['bangladeshi', 'bd', 'deshi', 'বাংলাদেশি', 'দেশি'],
  BR: ['brazilian'],
  CA: ['canadian'],
  CH: ['swiss', 'সুইস'],
  CN: ['chinese', 'চায়না', 'চাইনিজ'],
  DE: ['german', 'জার্মান'],
  DK: ['danish'],
  EG: ['egyptian'],
  ES: ['spanish'],
  FR: ['french', 'ফ্রেঞ্চ'],
  GB: ['uk', 'british', 'england', 'english', 'ব্রিটিশ', 'ইংল্যান্ড'],
  ID: ['indonesian'],
  IN: ['indian', 'ভারতীয়', 'ইন্ডিয়া', 'ইন্ডিয়ান'],
  IR: ['iranian', 'ইরানি'],
  IT: ['italian', 'ইতালিয়ান'],
  JP: ['japanese', 'জাপানি'],
  KR: ['korean', 'কোরিয়ান'],
  LK: ['lankan', 'srilanka', 'srilankan'],
  MM: ['burma', 'burmese', 'বার্মিজ'],
  MY: ['malaysian', 'মালয়েশিয়ান'],
  NL: ['dutch', 'holland', 'হল্যান্ড'],
  NP: ['nepali', 'নেপালি'],
  NZ: ['zealand'],
  PK: ['pakistani', 'পাকিস্তানি'],
  PL: ['polish'],
  SA: ['saudi', 'সৌদি'],
  SG: ['singaporean'],
  TH: ['thai', 'থাই'],
  TR: ['turkey', 'turkish'],
  US: ['us', 'usa', 'america', 'american', 'আমেরিকা', 'আমেরিকান'],
  VN: ['vietnamese'],
};

// "Bosnia and Herzegovina": words that name no country. Without this every search with "and" in it
// would also find Bosnia's products
const NOT_A_COUNTRY = new Set(['and', 'of', 'the', 'এবং', 'ও'].map(shopSearchKey));

let byKey: ReadonlyMap<string, ReadonlySet<CountryCode>> | undefined;

// Made at the first search and kept: the names never change while a server runs
function countriesByKey(): ReadonlyMap<string, ReadonlySet<CountryCode>> {
  if (byKey !== undefined) return byKey;
  const map = new Map<string, Set<CountryCode>>();
  for (const code of COUNTRY_CODES) {
    const texts = [countryName(code, 'en'), countryName(code, 'bn'), ...(ALSO[code] ?? [])];
    for (const word of texts.flatMap((text) => text.split(/[^\p{L}\p{M}]+/u))) {
      const key = shopSearchKey(word);
      if (key === '' || NOT_A_COUNTRY.has(key)) continue;
      const codes = map.get(key);
      if (codes === undefined) map.set(key, new Set([code]));
      else codes.add(code);
    }
  }
  byKey = map;
  return map;
}

// The countries one search word names, by its search key: a whole word only, and never a close one.
// "চিনি" (sugar) is "cini" and China is "cina", one letter apart: with pass 2's close words, or
// with the start of a word, a search for sugar would show everything made in China
export function countriesMatching(wordKey: string): CountryCode[] {
  return [...(countriesByKey().get(wordKey) ?? [])];
}
