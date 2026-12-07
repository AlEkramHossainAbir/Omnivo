import { shopImageSchema } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { bannerPictures, shopImage } from './media.js';

const PHOTO = { id: '0b6f8f6e-6a3c-4a49-9d4e-2f1c7b9a5e10', alt: 'Neem face wash, 150ml tube' };

describe('shopImage', () => {
  it('points at the size under the photo id in the public folder', () => {
    expect(shopImage('https://files.omnivosoft.com/omnivo', PHOTO, 'small')).toEqual({
      url: 'https://files.omnivosoft.com/omnivo/storefront/0b6f8f6e-6a3c-4a49-9d4e-2f1c7b9a5e10/small.webp',
      alt: 'Neem face wash, 150ml tube',
    });
  });

  it('makes addresses the contract takes, in dev and in production', () => {
    for (const base of ['http://localhost:9000/omnivo', 'https://media.omnivo.shop']) {
      expect(shopImageSchema.safeParse(shopImage(base, PHOTO, 'wide')).success).toBe(true);
    }
  });
});

// Step 29b: a tile has no desktop or phone picture, so both columns may be NULL
describe('bannerPictures', () => {
  const PHONE = { id: '6f1d2c3b-4a59-4e6f-8a7b-9c0d1e2f3a4b', alt: 'Neem face wash, phone' };

  it('gives both pictures of a hero or an image banner', () => {
    expect(bannerPictures({ desktopImage: PHOTO, phoneImage: PHONE })).toEqual({
      desktopImage: PHOTO,
      phoneImage: PHONE,
    });
  });

  it('is null when either one is missing, as on a tile', () => {
    expect(bannerPictures({ desktopImage: null, phoneImage: null })).toBeNull();
    expect(bannerPictures({ desktopImage: PHOTO, phoneImage: null })).toBeNull();
    expect(bannerPictures({ desktopImage: null, phoneImage: PHONE })).toBeNull();
  });
});
