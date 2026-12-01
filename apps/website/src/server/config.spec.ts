import { describe, expect, it } from 'vitest';

import { websiteConfigOf } from './config';

describe('websiteConfigOf', () => {
  it('drops the "/" at the end and keeps a path', () => {
    expect(websiteConfigOf('https://demo.omnivosoft.com/', 'http://api:3000')).toEqual({
      appUrl: 'https://demo.omnivosoft.com',
      apiUrl: 'http://api:3000',
    });
    expect(websiteConfigOf('http://localhost:5173', 'https://erp.example.com/api/').apiUrl).toBe(
      'https://erp.example.com/api',
    );
  });

  it('names the setting when a value is no web address', () => {
    expect(() => websiteConfigOf('demo.omnivosoft.com', 'http://api:3000')).toThrow(
      'APP_URL is not an address: demo.omnivosoft.com',
    );
    expect(() => websiteConfigOf('http://localhost:5173', 'api:3000')).toThrow(
      'API_URL must start with http:// or https://, not api:',
    );
  });
});
