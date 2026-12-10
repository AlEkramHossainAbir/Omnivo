import { describe, expect, it } from 'vitest';

import { photoTransitionName, smallPhotoOf } from './photo';

describe('smallPhotoOf', () => {
  it('names the small size next to the API’s large one', () => {
    expect(smallPhotoOf('https://files.example.com/storefront/3f2a/large.webp')).toBe(
      'https://files.example.com/storefront/3f2a/small.webp',
    );
  });

  it('gives nothing for a picture that is not the API’s large size', () => {
    expect(smallPhotoOf('/mock/products/neem.png')).toBeNull();
    expect(smallPhotoOf('https://files.example.com/storefront/3f2a/wide.webp')).toBeNull();
    // Only the end counts: a folder called large.webp is not the file
    expect(smallPhotoOf('https://files.example.com/large.webp/x.png')).toBeNull();
  });
});

describe('photoTransitionName', () => {
  it('pairs a card and its gallery by the listing', () => {
    expect(photoTransitionName('0b6c2a7e-1d1f-4e7a-9a43-6f3c3f1b2c4d')).toBe(
      'photo-0b6c2a7e-1d1f-4e7a-9a43-6f3c3f1b2c4d',
    );
    expect(photoTransitionName('lst-neem')).toBe('photo-lst-neem');
  });

  it('drops what a CSS identifier cannot hold', () => {
    expect(photoTransitionName('a b;c:"d"')).toBe('photo-abcd');
  });
});
