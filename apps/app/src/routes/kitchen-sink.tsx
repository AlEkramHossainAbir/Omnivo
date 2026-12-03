import {
  CheckmarkCircle02Icon,
  Clock01Icon,
  DeliveryTruck01Icon,
  InboxIcon,
  Medicine02Icon,
  PauseCircleIcon,
  PlusSignIcon,
  ShoppingCart01Icon,
  ScissorIcon,
  Settings01Icon,
  TShirtIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import type { Theme } from '@omnivo/contracts';
import { isLanguage, LANGUAGES, setLanguage, useLocale } from '@omnivo/i18n';
import {
  buildTree,
  Button,
  Card,
  CardHeader,
  Checkbox,
  Combobox,
  DataTable,
  dataTableColumns,
  DatePicker,
  DiscountInput,
  EmptyState,
  FormField,
  IconButton,
  MoneyInput,
  NavItem,
  PageHeader,
  parseIsoDate,
  Pill,
  type PillTone,
  PlanBanner,
  SectionHeader,
  SegmentedControl,
  SelectableCardGroup,
  Stepper,
  TextField,
  toast,
  toIsoDate,
  TreeList,
} from '@omnivo/ui';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { applyTheme, currentTheme } from '../lib/theme';

// শুধু dev-এ (router.tsx দেখুন) — তাই এই পেজের নিজের লেখা ইংরেজিতেই; ভাষা বদলালে
// component-এর নিজের লেখা, তারিখ, টাকা আর ক্যালেন্ডার কীভাবে বদলায় সেটা দেখাই উদ্দেশ্য

type Stage = 'cutting' | 'sewing' | 'shipped' | 'delayed' | 'on-hold';

// status রং শুধু অর্থের জন্য, আর প্রতিটার সাথে আইকন + লেখা (CLAUDE.md)
const STAGES = {
  cutting: { label: 'Cutting', tone: 'brand', icon: ScissorIcon },
  sewing: { label: 'Sewing', tone: 'brand', icon: TShirtIcon },
  shipped: { label: 'Shipped', tone: 'good', icon: CheckmarkCircle02Icon },
  delayed: { label: 'Delayed', tone: 'warn', icon: Clock01Icon },
  'on-hold': { label: 'On hold', tone: 'neutral', icon: PauseCircleIcon },
} satisfies Record<Stage, { label: string; tone: PillTone; icon: IconSvgElement }>;

interface BuyerPo {
  id: string;
  po: string;
  buyer: string;
  style: string;
  quantity: number;
  // টাকা string — API থেকে যেমন আসবে
  value: string;
  shipBy: string;
  stage: Stage;
}

const BUYERS = [
  'Nordwind Apparel GmbH',
  'Harbor & Pine Co.',
  'Maison Lune SA',
  'Kaito Retail KK',
  'Blue Anchor Ltd',
  'Stellar Kids Inc.',
] as const;
const STYLES = [
  'Knit polo',
  'Crew-neck tee',
  'Fleece hoodie',
  'Denim jacket',
  'Cargo trousers',
  "Ladies' blouse",
] as const;
const STAGE_KEYS = ['cutting', 'sewing', 'shipped', 'delayed', 'on-hold'] as const;

// seed-ওয়ালা ছোট random: প্রতিবার একই ১০,০০০ রো — reload-এ টেবিল বদলায় না, screenshot মেলে
function makePurchaseOrders(count: number): BuyerPo[] {
  let seed = 42;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  // [T, ...T[]]: অন্তত একটা উপাদান — তাই items[0] টাইপে T, undefined না
  const pick = <T,>(items: readonly [T, ...T[]]): T =>
    items[Math.floor(next() * items.length)] ?? items[0];

  return Array.from({ length: count }, (_, index) => {
    const quantity = 200 + Math.floor(next() * 48) * 100;
    const unitPrice = 180 + Math.floor(next() * 1270);
    return {
      id: String(index),
      po: `PO-${String(10000 + index)}`,
      buyer: pick(BUYERS),
      style: pick(STYLES),
      quantity,
      value: `${String(quantity * unitPrice)}.00`,
      shipBy: toIsoDate(new Date(2026, 9, 1 + Math.floor(next() * 120))),
      stage: pick(STAGE_KEYS),
    };
  });
}

// module-level: chunk লোড হওয়ার সময় একবার — DataTable-এর data রেফারেন্স স্থির থাকে
const PURCHASE_ORDERS = makePurchaseOrders(10_000);

const column = dataTableColumns<BuyerPo>();

function PurchaseOrderTable() {
  const { format } = useLocale();
  // format বদলায় শুধু ভাষা বদলালে — তখনই column নতুন করে
  const columns = useMemo(
    () =>
      column.columns([
        column.accessor('po', {
          header: 'PO',
          meta: { card: 'title' },
          // ID তাই monospace (CLAUDE.md → Typography)
          cell: ({ getValue }) => <span className="font-mono font-medium">{getValue()}</span>,
        }),
        column.accessor('buyer', { header: 'Buyer', meta: { card: 'subtitle' } }),
        column.accessor('style', { header: 'Style', meta: { card: 'detail' } }),
        column.accessor('quantity', {
          header: 'Qty (pcs)',
          meta: { align: 'end', card: 'detail' },
          cell: ({ getValue }) => format.number(getValue()),
        }),
        column.accessor('value', {
          header: 'Value',
          meta: { align: 'end', card: 'trailing' },
          cell: ({ getValue }) => format.money(getValue()),
        }),
        column.accessor('shipBy', {
          header: 'Ship by',
          meta: { card: 'detail' },
          cell: ({ getValue }) => {
            const date = parseIsoDate(getValue());
            return date ? format.date(date) : '';
          },
        }),
        column.accessor('stage', {
          header: 'Status',
          enableSorting: false,
          meta: { card: 'detail' },
          cell: ({ getValue }) => {
            const stage = STAGES[getValue()];
            return (
              <Pill tone={stage.tone} icon={stage.icon}>
                {stage.label}
              </Pill>
            );
          },
        }),
      ]),
    [format],
  );

  return (
    <DataTable
      label="Buyer purchase orders"
      data={PURCHASE_ORDERS}
      columns={columns}
      getRowId={(po) => po.id}
      showCount
      onRowClick={(po) => {
        toast(`${po.po} opened`);
      }}
    />
  );
}

const lcSchema = z.object({
  lcNumber: z.string().trim().min(3, 'Enter the LC number, like LC 0126-2409.'),
  // MoneyInput সবসময় "" অথবা ঠিক ২ ঘর দশমিক দেয়
  amount: z.string().regex(/^\d+\.\d{2}$/, 'Enter the LC amount.'),
  shipBy: z.string().min(1, 'Pick the latest shipment date.'),
  buyer: z.string().min(1, 'Pick the buyer who opens the LC.'),
  bank: z.string().trim(),
  // DiscountInput (step 15b): a percent or an amount, the type beside it
  discount: z.string(),
  discountType: z.enum(['percent', 'amount']),
  partialShipment: z.boolean(),
});

function LetterOfCreditForm() {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(lcSchema),
    defaultValues: {
      lcNumber: '',
      amount: '',
      shipBy: '',
      buyer: '',
      bank: '',
      discount: '',
      // as const: the literal, not string, so it matches the schema's enum
      discountType: 'percent' as const,
      partialShipment: false,
    },
  });
  // The Combobox demo searches a fixed list here; the app searches the server (customer picker)
  const [buyerSearch, setBuyerSearch] = useState('');
  const buyerOptions = BUYERS.filter((buyer) =>
    buyer.toLowerCase().includes(buyerSearch.trim().toLowerCase()),
  ).map((buyer) => ({ value: buyer, label: buyer, detail: 'Buyer · EUR' }));

  const onSubmit = handleSubmit((values) => {
    toast(`${values.lcNumber} saved as draft`);
  });

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="grid gap-5 p-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          label="LC number"
          placeholder="LC 0126-2409"
          {...register('lcNumber')}
          error={errors.lcNumber?.message}
        />
        <TextField
          label="Issuing bank"
          optional
          hint="Leave empty if the buyer has not named one yet."
          placeholder="Dutch-Bangla Bank"
          {...register('bank')}
          error={errors.bank?.message}
        />
        <FormField control={control} name="amount" label="LC amount">
          {(field) => <MoneyInput {...field} placeholder="0.00" />}
        </FormField>
        <FormField control={control} name="shipBy" label="Latest shipment date">
          {(field) => <DatePicker {...field} />}
        </FormField>
        <Controller
          control={control}
          name="discountType"
          render={({ field: typeField }) => (
            <FormField control={control} name="discount" label="Buyer's discount" optional>
              {(field) => (
                <DiscountInput
                  {...field}
                  placeholder="0.00"
                  discountType={typeField.value}
                  onDiscountTypeChange={typeField.onChange}
                />
              )}
            </FormField>
          )}
        />
        <FormField control={control} name="buyer" label="Applicant (buyer)">
          {(field) => (
            <Combobox
              {...field}
              selectedLabel={field.value === '' ? null : field.value}
              options={buyerOptions}
              search={buyerSearch}
              onSearchChange={setBuyerSearch}
              placeholder="Pick a buyer"
              searchPlaceholder="Search buyers"
            />
          )}
        </FormField>
      </div>
      <Controller
        control={control}
        name="partialShipment"
        render={({ field }) => (
          <Checkbox
            id="partialShipment"
            label="Allow partial shipment"
            checked={field.value}
            onCheckedChange={(checked) => {
              field.onChange(checked === true);
            }}
          />
        )}
      />
      <div className="flex justify-end border-t border-line pt-5">
        <Button type="submit">Save draft</Button>
      </div>
    </form>
  );
}

// The wizard's pieces, with the same kind of content as onboarding.tsx (English: the kitchen sink
// is a dev tool and stays English)
const WIZARD_STEPS = ['Business type', 'Company details', 'Invite team'];
const INDUSTRY_OPTIONS = [
  {
    value: 'garments',
    icon: TShirtIcon,
    title: 'Garments & textiles',
    description: 'Buyer POs, LCs, cutting and sewing',
  },
  {
    value: 'pharma',
    icon: Medicine02Icon,
    title: 'Pharmaceuticals',
    description: 'Batches, expiry dates and depots',
  },
  {
    value: 'distribution',
    icon: DeliveryTruck01Icon,
    title: 'Distribution',
    description: 'Depots, deliveries and retailer credit',
  },
] as const;

function WizardParts() {
  const [step, setStep] = useState(1);
  const [industry, setIndustry] = useState<(typeof INDUSTRY_OPTIONS)[number]['value'] | null>(
    'garments',
  );
  return (
    <div className="grid gap-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Stepper label="Setup steps" steps={WIZARD_STEPS} current={step} />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setStep((step + 1) % WIZARD_STEPS.length);
          }}
        >
          Next step
        </Button>
      </div>
      <SelectableCardGroup
        legend="Business type"
        options={INDUSTRY_OPTIONS}
        value={industry}
        onChange={setIndustry}
      />
    </div>
  );
}

const THEME_OPTIONS = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

export function KitchenSinkPage() {
  const { language, format } = useLocale();
  // শুধু এই ডিভাইসে দেখার জন্য — অ্যাকাউন্টে সেভ হয় user মেনু থেকে (savePreference)
  const [theme, setTheme] = useState<Theme>(currentTheme);
  const today = new Date();

  return (
    <div className="grid max-w-6xl gap-5">
      <PageHeader
        title="Kitchen sink"
        description="Every shared component, in both themes and both languages."
        actions={
          <>
            <SegmentedControl
              label="Theme"
              value={theme}
              options={THEME_OPTIONS}
              onChange={(next) => {
                setTheme(next);
                applyTheme(next);
              }}
            />
            <SegmentedControl
              label="Language"
              value={language}
              options={LANGUAGES.map((option) => ({ value: option.code, label: option.label }))}
              onChange={(next) => {
                if (isLanguage(next)) void setLanguage(next);
              }}
            />
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Buttons and status" subtitle="One primary button per view" />
          <div className="grid gap-4 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() => {
                  toast('Workspace created');
                }}
              >
                Show toast
              </Button>
              <Button variant="secondary">Export</Button>
              <Button variant="secondary" size="sm">
                Retry
              </Button>
              <Button disabled>Disabled</Button>
              <IconButton icon={Settings01Icon} label="Settings" />
            </div>
            <div className="flex flex-wrap gap-2">
              {Object.values(STAGES).map((stage) => (
                <Pill key={stage.label} tone={stage.tone} icon={stage.icon}>
                  {stage.label}
                </Pill>
              ))}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Formatting" subtitle="Follows the selected language" />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-5 text-body-sm">
            <dt className="text-ink-3">Money</dt>
            <dd className="tabular-nums">{format.money('1842600')}</dd>
            <dt className="text-ink-3">Unit price</dt>
            <dd className="tabular-nums">{format.money('184.5', { decimals: 2 })}</dd>
            <dt className="text-ink-3">Quantity</dt>
            <dd className="tabular-nums">{format.number(4800)}</dd>
            <dt className="text-ink-3">Date</dt>
            <dd className="tabular-nums">{format.date(today)}</dd>
            <dt className="text-ink-3">Period</dt>
            <dd>{format.month(today)}</dd>
          </dl>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Form"
          subtitle="React Hook Form + Zod, with money, date and checkbox controls"
        />
        <LetterOfCreditForm />
      </Card>

      <Card>
        <CardHeader title="Wizard" subtitle="Stepper and selectable cards, from onboarding" />
        <WizardParts />
      </Card>

      <Card>
        <CardHeader title="Empty state" />
        <EmptyState
          icon={InboxIcon}
          title="No buyer POs yet"
          description="Record a buyer PO to track cutting, sewing and shipment against the LC."
          action={
            <Button size="sm">
              <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
              Add buyer PO
            </Button>
          }
        />
      </Card>

      <Card>
        <CardHeader
          title="Plan banner and locked link"
          subtitle="Step 24c: brand while the days run out, warn when nearly gone, crit when read only"
        />
        {/* overflow-hidden: the banner is edge to edge in the shell, so here it meets the card's
            round corners */}
        <div className="grid gap-px overflow-hidden">
          <PlanBanner tone="brand" label="Plan" action={<a href="#plans">Choose a plan</a>}>
            Your free trial ends in 6 days, on 30 Dec 2026.
          </PlanBanner>
          <PlanBanner tone="warn" label="Plan" action={<a href="#plans">Pay now</a>}>
            Your plan ended on 30 Dec 2026. Pay by 6 Jan 2027 to keep working: after that the
            workspace is read only.
          </PlanBanner>
          <PlanBanner tone="crit" label="Plan">
            This workspace is read only since 6 Jan 2027. Ask a workspace owner to choose a plan.
          </PlanBanner>
        </div>
        <div className="grid max-w-61 gap-px p-5">
          <NavItem href="#purchase-orders" icon={ShoppingCart01Icon} lockLabel="not in your plan">
            Purchase orders
          </NavItem>
          <NavItem href="#approvals" icon={Clock01Icon} count={3} countTone="crit">
            Approvals
          </NavItem>
        </div>
      </Card>

      <section className="grid gap-3">
        <SectionHeader
          title="Tree list"
          subtitle="Groups open and close; the page keeps the open state (chart of accounts, step 9)"
        />
        <CategoryTree />
      </section>

      <section className="grid gap-3">
        <SectionHeader
          title="Data table"
          subtitle="10,000 buyer POs, virtualized. Cards below 860px. Click a header to sort."
        />
        <PurchaseOrderTable />
      </section>
    </div>
  );
}

interface Category {
  id: string;
  parentId: string | null;
  name: string;
}

// Product categories of a garments factory — the kind of list step 12 shows with this component
const CATEGORIES: Category[] = [
  { id: 'fabric', parentId: null, name: 'Fabrics' },
  { id: 'knit', parentId: 'fabric', name: 'Knit (single jersey, rib)' },
  { id: 'woven', parentId: 'fabric', name: 'Woven (denim, twill)' },
  { id: 'trims', parentId: null, name: 'Trims and accessories' },
  { id: 'buttons', parentId: 'trims', name: 'Buttons' },
  { id: 'labels', parentId: 'trims', name: 'Care labels' },
  { id: 'thread', parentId: null, name: 'Sewing thread' },
];

function CategoryTree() {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const nodes = useMemo(
    () =>
      buildTree(CATEGORIES, {
        id: (category) => category.id,
        parentId: (category) => category.parentId,
        compare: (a, b) => a.name.localeCompare(b.name),
      }),
    [],
  );
  return (
    <TreeList
      label="Product categories"
      nodes={nodes}
      isOpen={(id) => !closed.has(id)}
      onToggle={(id) => {
        setClosed((current) => {
          const next = new Set(current);
          if (!next.delete(id)) next.add(id);
          return next;
        });
      }}
      toggleLabel={(category, open) => `${open ? 'Hide' : 'Show'} ${category.name}`}
      renderRow={(category) => <span className="truncate text-body-sm">{category.name}</span>}
    />
  );
}
