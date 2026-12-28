import { asciiDigits } from '@omnivo/contracts';

// Step 44b: the last look at the AI's answer before a customer gets it. Every amount of money and
// every link in it must have come from us in this run: from a tool's answer, the state or the owner's
// notes. The prompt asks the model for the same, but a prompt is a wish and this is a rule
const NUMBER = String.raw`\d[\d,]*(?:\.\d+)?`;
const AMOUNT = new RegExp(
  String.raw`(?:৳|\btk\.?|\bbdt|\btaka|টাকা)\s*(${NUMBER})|(${NUMBER})\s*(?:৳|/-|tk\b|bdt\b|taka\b|টাকা)`,
  'giu',
);
const LINK = /(?:https?:\/\/|www\.)[^\s<>"]+/giu;

// "1,247.50" and "1247.5" are one amount
function plain(number: string): string {
  const [whole = '', decimals = ''] = number.replaceAll(',', '').split('.');
  const cut = decimals.replace(/0+$/, '');
  const start = whole.replace(/^0+(?=\d)/, '');
  return cut === '' ? start : `${start}.${cut}`;
}

function linksOf(text: string): string[] {
  // The full stop after a link belongs to the sentence
  return [...text.matchAll(LINK)].map(([link]) => link.replace(/[.,;:!?)\]।]+$/u, ''));
}

// What the answer says and none of the sources do. [] = it may go out
export function unknownFacts(answer: string, sources: readonly string[]): string[] {
  const known = asciiDigits(sources.join('\n'));
  const numbers = new Set([...known.matchAll(new RegExp(NUMBER, 'g'))].map(([n]) => plain(n)));
  const links = new Set(linksOf(known));
  const amounts = [...asciiDigits(answer).matchAll(AMOUNT)].map((match) =>
    plain(match[1] ?? match[2] ?? ''),
  );
  return [
    ...amounts.filter((amount) => !numbers.has(amount)),
    ...linksOf(answer).filter((link) => !links.has(asciiDigits(link))),
  ];
}
