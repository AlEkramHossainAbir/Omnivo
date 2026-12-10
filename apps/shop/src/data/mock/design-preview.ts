import {
  SHOP_DESIGN_IDS,
  SHOP_DESIGN_PREVIEW_MINUTES,
  type ShopDesignId,
  type ShopDesignPreview,
} from '@omnivo/contracts';

// Step 29e: the mock's design preview links. The API makes a random token per link and keeps its
// hash in Redis; the mock has no ERP to make one, so each design has one fixed token, like the
// mock's phone code (123456). The e2e tests open /?design-preview=<token>, and anyone running the
// mock shop can too. `satisfies Record<ShopDesignId, …>`: a design added to SHOP_DESIGN_IDS fails
// the type check here until it has a token. Each is 22 characters of the token's alphabet, so it
// passes shopDesignPreviewTokenSchema like a real one
export const MOCK_PREVIEW_TOKENS = {
  classic: 'mock-preview-classic00',
  bento: 'mock-preview-bento0000',
} as const satisfies Record<ShopDesignId, string>;

// The design a mock token shows, or null for any other value
export function mockPreviewDesign(token: string): ShopDesignId | null {
  // Over SHOP_DESIGN_IDS, not Object.entries: entries would widen the key to string
  return SHOP_DESIGN_IDS.find((design) => MOCK_PREVIEW_TOKENS[design] === token) ?? null;
}

// The answer of POST /public/v1/design-preview, as the API gives it: the design and the end of the
// 30 minutes, from the moment the link is opened
export function mockOpenPreview(token: string, now: Date): ShopDesignPreview | null {
  const design = mockPreviewDesign(token);
  if (design === null) return null;
  const expiresAt = new Date(now.getTime() + SHOP_DESIGN_PREVIEW_MINUTES * 60_000).toISOString();
  return { design, expiresAt };
}
