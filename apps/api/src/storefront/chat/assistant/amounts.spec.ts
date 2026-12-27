import { describe, expect, it } from 'vitest';

import { unknownFacts } from './amounts.js';

const SOURCE = '{"price":"229","total":"1247.5","link":"https://shop.test/p/neem"}';

describe('unknownFacts', () => {
  it.each([
    'It is ৳229.',
    'It is 229 Tk',
    'দাম ২২৯ টাকা',
    'Total ৳1,247.50, see https://shop.test/p/neem.',
    'We are open 9 to 5 and have 12 kinds.',
  ])('lets through %s', (answer) => {
    expect(unknownFacts(answer, [SOURCE])).toEqual([]);
  });

  it.each([
    ['Only ৳199 for you', ['199']],
    ['মাত্র ১৯৯ টাকা', ['199']],
    ['150/- with delivery', ['150']],
    ['Pay at https://evil.test/pay', ['https://evil.test/pay']],
    ['See www.evil.test', ['www.evil.test']],
    ['See https://shop.test/p/neem-2', ['https://shop.test/p/neem-2']],
  ])('stops %s', (answer, unknown) => {
    expect(unknownFacts(answer, [SOURCE])).toEqual(unknown);
  });
});
