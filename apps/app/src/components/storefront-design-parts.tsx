import {
  BabyBottleIcon,
  Book02Icon,
  Bread01Icon,
  CheckmarkBadge01Icon,
  CleaningBucketIcon,
  CreditCardIcon,
  CustomerSupportIcon,
  DashboardSquare01Icon,
  DeliveryReturn01Icon,
  DeliveryTruck01Icon,
  FishIcon,
  GiftIcon,
  Honey01Icon,
  JarIcon,
  Leaf01Icon,
  Location01Icon,
  Medicine02Icon,
  MilkCartonIcon,
  NutIcon,
  OilBarrelIcon,
  OrangeIcon,
  PepperIcon,
  PerfumeIcon,
  RiceBowl01Icon,
  RunningShoesIcon,
  SmartphoneIcon,
  SoftDrink01Icon,
  SteakIcon,
  TeaIcon,
  ToyBrickIcon,
  TShirtIcon,
  WheatIcon,
} from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';
import type { ShopCategoryIcon, ShopPromiseIcon } from '@omnivo/contracts';

// Step 29b: the ERP's drawing of the keys a design maps to its own icons (SHOP_CATEGORY_ICONS and
// SHOP_PROMISE_ICONS). The DB keeps the key, never an icon's name; each shop design draws a key
// with its own icon (Bento: apps/shop/src/designs/bento/category-icons.ts, step 29c), and the ERP
// draws it here with the app's HugeIcons, so a select can show what a key means. `satisfies`
// fails the type check when a key added to the list has no icon here.

export const CATEGORY_ICON_GLYPHS = {
  honey: Honey01Icon,
  oil: OilBarrelIcon,
  rice: RiceBowl01Icon,
  spice: PepperIcon,
  tea: TeaIcon,
  nut: NutIcon,
  fruit: OrangeIcon,
  milk: MilkCartonIcon,
  bakery: Bread01Icon,
  meat: SteakIcon,
  fish: FishIcon,
  baby: BabyBottleIcon,
  beauty: PerfumeIcon,
  medicine: Medicine02Icon,
  cleaning: CleaningBucketIcon,
  phone: SmartphoneIcon,
  clothes: TShirtIcon,
  shoes: RunningShoesIcon,
  books: Book02Icon,
  toys: ToyBrickIcon,
  gifts: GiftIcon,
  leaf: Leaf01Icon,
  jar: JarIcon,
  bottle: SoftDrink01Icon,
  sack: WheatIcon,
  all: DashboardSquare01Icon,
} as const satisfies Record<ShopCategoryIcon, IconSvgElement>;

export const PROMISE_ICON_GLYPHS = {
  origin: Location01Icon,
  delivery: DeliveryTruck01Icon,
  payment: CreditCardIcon,
  returns: DeliveryReturn01Icon,
  quality: CheckmarkBadge01Icon,
  support: CustomerSupportIcon,
} as const satisfies Record<ShopPromiseIcon, IconSvgElement>;
