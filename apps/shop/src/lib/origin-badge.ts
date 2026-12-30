// Step 46: the look of the country badge ("India"), one per design, in each design's own tokens. In a
// file of its own because Astro pages, the cart drawers' templates and the checkout islands all draw
// it. Words only, no flag: a flag is an emoji on some systems and two letters on others. A long name
// ("মার্কিন যুক্তরাষ্ট্র") goes to the next line whole; max-w-full and truncate are for a card
// narrower than the name
const SHAPE = 'max-w-full truncate rounded-full px-2 py-0.5 text-[12px] leading-4 font-semibold';

export const ORIGIN_BADGE = {
  classic: `${SHAPE} bg-cream text-brand`,
  bento: `${SHAPE} bg-soft text-ink`,
} as const;
