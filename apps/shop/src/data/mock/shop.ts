import {
  type PublicShop,
  SHOP_TEXT_PAGES,
  type ShopCategory,
  shopDesignOf,
} from '@omnivo/contracts';

// Step 26a: a made-up shop with the words and colors of the Figma design. Its name is the tenant's
// shop name; the Figma file shows "Omnivo" there, so the mock uses it too.
export const mockShop = {
  name: 'Omnivo',
  logo: null,
  icon: null,
  language: 'en',
  theme: { brand: '#005859', accent: '#b8ef69' },
  hotline: '+880 1786 120356',
  timeZone: 'Asia/Dhaka',
  address: 'Amigo 14 Square, House No :59/C-61/C Suite No : B-2, Level-2, Asad Ave, Dhaka 1207.',
  // Step 36b: none, so the mock's home page shows the shop's own sentence, as most shops do
  seoDescription: null,
  social: {
    facebook: 'https://facebook.com/',
    instagram: 'https://instagram.com/',
    x: 'https://x.com/',
    linkedin: 'https://linkedin.com/',
  },
  // Step 26h: the mock has written all four (pages.ts; tracking.spec.ts checks each is there)
  pages: [...SHOP_TEXT_PAGES],
  // Step 29a: the mock's design. The server's SHOP_MOCK_DESIGN may pick another (data/source.ts),
  // so the e2e tests can run one server per design. Step 29b: with its settings, built the way the
  // API builds them
  design: shopDesignOf('classic', {}),
  // Step 29d.1: Classic has no language switch. Step 29d.7: a mock in a design that has one turns
  // it on (withMockDesign in mock-source.ts), as the API sends it for a tenant who did
  languageSwitch: false,
  // Step 29e: the mock shop is never a preview until 29e.5 gives the mock a preview cookie
  preview: false,
  // Step 29f: the mock shop has no own domain
  ownDomain: null,
  // Step 35a: off, as in a new shop. SHOP_MOCK_ACCOUNTS=on turns them on (withMockAccounts)
  accounts: false,
  // Step 45: no bot, as in a new shop. SHOP_MOCK_CHATS=on adds one (withMockChats)
  chats: [],
} satisfies PublicShop;

const categoryRows = [
  { id: 'cat-food', slug: 'food', name: 'Food', parentId: null },
  { id: 'cat-cosmetics', slug: 'cosmetics', name: 'Cosmetics', parentId: null },
  { id: 'cat-beverages', slug: 'beverages', name: 'Beverages', parentId: null },
  { id: 'cat-household', slug: 'household', name: 'Household', parentId: null },
  { id: 'cat-tea', slug: 'tea', name: 'Tea', parentId: 'cat-beverages' },
  { id: 'cat-diabetic', slug: 'diabetic-care', name: 'Diabetic care', parentId: 'cat-food' },
  // Step 26d: two more under Cosmetics, so /c/cosmetics shows the listings of a category it holds
  // and the category drawer has a top category with more than one child
  { id: 'cat-skin-care', slug: 'skin-care', name: 'Skin care', parentId: 'cat-cosmetics' },
  { id: 'cat-hair-care', slug: 'hair-care', name: 'Hair care', parentId: 'cat-cosmetics' },
] satisfies Omit<ShopCategory, 'altName' | 'icon' | 'tint'>[];

// Step 29b: the mock's categories have no second name, icon or tint; 29b.6 gives Bento's mock its
// own. Added in one place, so the rows above stay as they were
export const mockCategories: ShopCategory[] = categoryRows.map((category) => ({
  ...category,
  altName: null,
  icon: null,
  tint: null,
}));
