import { shopDesignSchema } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { homeNeeds } from './needs';

describe('homeNeeds', () => {
  it('asks nothing more for Classic, so nirvorshop makes the calls it always made', () => {
    expect(homeNeeds(shopDesignSchema.parse({ id: 'classic' }))).toEqual({ checkout: false });
  });

  it('asks for the checkout settings only when Bento says the shop’s own facts', () => {
    expect(homeNeeds(shopDesignSchema.parse({ id: 'bento' }))).toEqual({ checkout: true });
    const written = shopDesignSchema.parse({
      id: 'bento',
      settings: { promises: [{ icon: 'support', title: 'We answer', line: '' }] },
    });
    expect(homeNeeds(written)).toEqual({ checkout: false });
  });
});
