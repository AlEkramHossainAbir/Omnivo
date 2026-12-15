import type { ShopDesignId } from '@omnivo/contracts';

// Step 35a: the account pages are the same in every design but for their look, so their markup is
// written once (this folder) and each design gives its classes here. A map of every id: a design
// added to SHOP_DESIGN_IDS without its classes fails the type check.
export interface AccountLook {
  // A section's title on the page
  heading: string;
  label: string;
  input: string;
  // The arrow of a select sits on the input's right
  select: string;
  error: string;
  // The page's one main action, at full width
  primary: string;
  // Every other button, and a link that looks like one
  secondary: string;
  link: string;
  text: string;
  hint: string;
  // A soft box (the notice, the test code), and a list of rows with its rows
  box: string;
  list: string;
  row: string;
  photo: string;
  total: string;
  badge: string;
}

const press =
  'transition-[background-color,color,scale] duration-150 ease-shop active:scale-[0.98]';

export const ACCOUNT_LOOKS: Record<ShopDesignId, AccountLook> = {
  classic: {
    heading: 'text-sf-subtitle font-semibold',
    label: 'font-semibold',
    input:
      'h-12 w-full min-w-0 rounded-lg border border-field bg-card px-4 transition-colors duration-150 placeholder:text-muted hover:border-muted-line focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand aria-invalid:border-promo',
    select: 'appearance-none pr-11',
    error: 'flex items-start gap-1.5 text-sf-small font-medium text-promo focus:outline-none',
    primary: `flex h-13 w-full items-center justify-center rounded-lg bg-accent px-6 font-semibold hover:bg-brand hover:text-accent ${press}`,
    secondary: `flex h-11 items-center justify-center gap-2 rounded-lg bg-cream px-5 font-semibold hover:bg-accent disabled:text-muted ${press}`,
    link: 'font-semibold underline underline-offset-3',
    text: 'text-body',
    hint: 'text-sf-small text-muted',
    box: 'flex items-start gap-2 rounded-lg bg-canvas px-4 py-3 text-sf-small font-medium text-body',
    list: 'flex flex-col divide-y divide-rule rounded-lg border border-rule bg-card',
    row: 'relative flex items-center gap-4 p-4',
    photo: 'bg-canvas',
    total: 'text-price',
    badge: 'bg-cream',
  },
  bento: {
    heading: 'text-[18px] leading-6 font-extrabold text-ink',
    label: 'text-[15px] font-semibold text-ink',
    input:
      'h-12 w-full min-w-0 rounded-2xl border border-field bg-card px-4 text-[16px] text-ink transition-[border-color,box-shadow] duration-150 outline-none placeholder:text-muted focus:border-brand focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--brand)_14%,transparent)] aria-invalid:border-sale',
    select: 'appearance-none pr-11',
    error: 'flex items-start gap-1.5 text-sf-small font-semibold text-sale focus:outline-none',
    primary: `flex h-14 w-full items-center justify-center rounded-2xl bg-accent px-6 text-[16px] font-bold text-brand hover:bg-brand hover:text-accent ${press}`,
    secondary: `flex h-11 items-center justify-center gap-2 rounded-2xl bg-soft px-5 text-[15px] font-bold text-ink hover:bg-field disabled:text-muted ${press}`,
    link: 'font-semibold text-brand underline underline-offset-3',
    text: 'text-[15px] leading-6 text-body',
    hint: 'text-sf-small text-muted',
    box: 'flex items-start gap-2 rounded-2xl bg-soft px-4 py-3 text-sf-small font-medium text-body',
    list: 'flex flex-col divide-y divide-rule rounded-[20px] border border-rule bg-card',
    row: 'relative flex items-center gap-4 p-4',
    photo: 'bg-tint',
    total: 'text-ink',
    badge: 'bg-soft text-ink',
  },
};
