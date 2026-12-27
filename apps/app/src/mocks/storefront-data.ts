import {
  addMoney,
  compareQuantity,
  type CreateStorefrontCategoryInput,
  type CreateStorefrontListingInput,
  type CreateStorefrontSettingsInput,
  type CreateStorefrontUploadInput,
  type ErrorCode,
  followProduct,
  listingNameOf,
  listingPricing,
  MAX_BULK_VARIANTS,
  ownPrice,
  plainQuantity,
  priceOfUnit,
  type Product,
  sameListing,
  SHOP_SLOT_DAYS_DEFAULT,
  type ShopDeliverySlot,
  type ShopCodCheck,
  type ShopDeliveryZone,
  slugFromName,
  STOREFRONT_IMAGE_MAX_PIXELS,
  STOREFRONT_IMAGE_MIN_SIDE,
  STOREFRONT_SLUG_MAX,
  type StorefrontBulkCreated,
  type StorefrontBulkCreateInput,
  type StorefrontBulkPreviewItem,
  type StorefrontBulkPublished,
  type StorefrontBulkPublishInput,
  type StorefrontCandidate,
  type storefrontCandidateQuerySchema,
  type StorefrontCategory,
  type StorefrontImage,
  type StorefrontImageView,
  type StorefrontListing,
  type storefrontListingQuerySchema,
  type StorefrontListingSummary,
  type StorefrontProductStatus,
  type StorefrontPublishSkip,
  type StorefrontReadiness,
  type StorefrontSale,
  type StorefrontSettings,
  type StorefrontSetup,
  storefrontSubdomainSchema,
  type StorefrontUpload,
  toBaseQuantity,
  type UpdateStorefrontCategoryInput,
  type UpdateStorefrontListingInput,
  type UpdateStorefrontSettingsInput,
} from '@omnivo/contracts';
import type { z } from 'zod';

import { mockCodCalls, type Workspace } from './fixtures';
import { MockProblem } from './mock';
import { pageOf } from './sales-document-data';
import { balancesOf, findVariant } from './stock-data';
import { checkDeliveryService, deliveryChoicesOf } from './storefront-order-data';
import { checkOnline } from './storefront-payment-data';
import {
  type MockCategory,
  type MockListing,
  type MockPhoto,
  type MockShop,
  PLACEHOLDER,
} from './storefront-seed';
import { checkVersion, diff, record, type WorkspaceData } from './workspace-data';

// Step 26g: the workspace's online shop, with the API's rules (apps/api/src/storefront/admin/): its
// settings and launch, its categories, its listings and the photos' upload and image job. What it
// keeps, and the garments workspace's open shop, are in storefront-seed.ts.

// The shop's own address, as the API makes it in dev (shop-url.ts: SHOP_BASE_DOMAIN=localhost and
// the shop's dev port). "View shop" opens it; the mock has no shop behind it
const BASE_DOMAIN = 'localhost';
const SHOP_PORT = 4321;

export function shopUrl(subdomain: string, path = ''): string {
  return `http://${subdomain}.${BASE_DOMAIN}:${String(SHOP_PORT)}${path}`;
}

// Step 29f.6: the shop's links follow its active own domain, like the API's shopUrl(config,
// shopAddressOf()) since 29f.3; a pending, failed or removed one leaves the subdomain
export function shopLinkOf(data: WorkspaceData, subdomain: string, path = ''): string {
  const domain = data.storefront.domain;
  return domain?.status === 'active'
    ? `https://${domain.hostname}${path}`
    : shopUrl(subdomain, path);
}

// Other workspaces' shops: the API's unique index refuses their subdomains on the first save
// (storefront_subdomain_taken). "nirvor" is 26f's demo shop
const OTHER_SHOPS: ReadonlySet<string> = new Set(['nirvor']);

// How long the pretend image job takes, from "complete" to ready. The editor asks every 2
// seconds, so its first question after the upload already finds the photo ready
const MOCK_PREPARE_MS = 1_500;

export function now(): string {
  return new Date().toISOString();
}

function money(value: string): string {
  return addMoney(value, '0');
}

export function fieldProblem(code: ErrorCode, field: string): MockProblem {
  return new MockProblem(409, code, { [field]: [code] });
}

export function notSetUp(): MockProblem {
  return new MockProblem(409, 'storefront_not_set_up');
}

export function notFound(): MockProblem {
  return new MockProblem(404, 'not_found');
}

// ---------------------------------------------------------------------------------------------
// Settings and the launch (settings.service.ts)

function activeWarehouse(data: WorkspaceData, id: string | null): boolean {
  return (
    id !== null &&
    data.stock.warehouses.some((place) => place.id === id && place.archivedAt === null)
  );
}

// A published listing the shop would show: its product and variant not archived. Step 26h: a
// collection's "in the shop" count uses it too
export function showable(data: WorkspaceData, listing: MockListing): boolean {
  if (listing.publishedAt === null) return false;
  const found = findVariant(data, listing.variantId);
  return found?.product.archivedAt === null && found.variant.archivedAt === null;
}

function readinessOf(data: WorkspaceData, shop: MockShop): StorefrontReadiness {
  return {
    warehouse: activeWarehouse(data, shop.defaultWarehouseId),
    zone: shop.deliveryZones.length > 0,
    listing: data.storefront.listings.some((listing) => showable(data, listing)),
  };
}

function toSettings(data: WorkspaceData, shop: MockShop): StorefrontSettings {
  return {
    ...shop,
    shopUrl: shopLinkOf(data, shop.subdomain),
    readiness: readinessOf(data, shop),
  };
}

export function setupOf(data: WorkspaceData, workspace: Workspace): StorefrontSetup {
  const shop = data.storefront.shop;
  const slug = workspace.slug;
  return {
    baseDomain: BASE_DOMAIN,
    shop: shop === null ? null : toSettings(data, shop),
    suggested: {
      subdomain: storefrontSubdomainSchema.safeParse(slug).success ? slug : '',
      name: data.settings.companyName,
      hotline: data.settings.phone ?? '',
      address: data.settings.address ?? '',
    },
    // Step 27b: the services the delivery charge may be billed as (storefront-order-data.ts)
    deliveryChoices: deliveryChoicesOf(data),
    smsCodeReady: !mockCodCalls(),
  };
}

// A saved zone keeps its id; a new one (or an id the shop never had) gets a new one
function zoneIds(
  input: CreateStorefrontSettingsInput['deliveryZones'],
  before: readonly ShopDeliveryZone[],
): ShopDeliveryZone[] {
  const saved = new Set(before.map((zone) => zone.id));
  const used = new Set<string>();
  return input.map((zone) => {
    let id = zone.id !== null && saved.has(zone.id) && !used.has(zone.id) ? zone.id : null;
    while (id === null || used.has(id)) id = `zone-${crypto.randomUUID().slice(0, 8)}`;
    used.add(id);
    return { id, name: zone.name, charge: money(zone.charge) };
  });
}

// Step 29d.5: the slots as the API's slotIds() and keptSlots() keep them. Sent: a saved slot keeps
// its id, a new one gets one, and a zone the save does not keep is refused on the slot's box. Left
// out (a Classic shop's form): the saved ones, less the zones this save deleted
function slotsOf(
  input: CreateStorefrontSettingsInput['deliverySlots'],
  before: readonly ShopDeliverySlot[],
  zones: readonly ShopDeliveryZone[],
): ShopDeliverySlot[] {
  const kept = new Set(zones.map((zone) => zone.id));
  if (input === undefined) {
    return before.flatMap((slot) => {
      const zoneIds = slot.zoneIds.filter((id) => kept.has(id));
      return zoneIds.length === 0 ? [] : [{ ...slot, zoneIds }];
    });
  }
  const saved = new Set(before.map((slot) => slot.id));
  const used = new Set<string>();
  const slots = input.map((slot, index): ShopDeliverySlot => {
    if (slot.zoneIds.some((id) => !kept.has(id))) {
      const field = `deliverySlots.${String(index)}.zoneIds`;
      throw new MockProblem(422, 'storefront_slot_zone_unknown', {
        [field]: ['storefront_slot_zone_unknown'],
      });
    }
    let id = slot.id !== null && saved.has(slot.id) && !used.has(slot.id) ? slot.id : null;
    while (id === null || used.has(id)) id = `slot-${crypto.randomUUID().slice(0, 8)}`;
    used.add(id);
    return { ...slot, id };
  });
  return slots.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
}

// Step 29d.5: `before` is the saved shop (null on the first save), because each of 29d's four
// fields left out of the form keeps what is saved, as in the API's columnsOf()
function fieldsOf(input: CreateStorefrontSettingsInput, before: MockShop | null) {
  const zones = zoneIds(input.deliveryZones, before?.deliveryZones ?? []);
  return {
    subdomain: input.subdomain,
    name: input.name.normalize('NFC'),
    language: input.language,
    hotline: input.hotline,
    address: input.address,
    // Step 36b: as the API's columnsOf()
    seoDescription:
      input.seoDescription === undefined ? (before?.seoDescription ?? null) : input.seoDescription,
    facebookUrl: input.facebookUrl,
    instagramUrl: input.instagramUrl,
    xUrl: input.xUrl,
    linkedinUrl: input.linkedinUrl,
    defaultWarehouseId: input.defaultWarehouseId,
    deliveryZones: zones,
    freeDeliveryFrom: input.freeDeliveryFrom === null ? null : money(input.freeDeliveryFrom),
    minimumOrder: input.minimumOrder === null ? null : money(input.minimumOrder),
    paymentMethods: input.paymentMethods,
    // Step 27b: checked by checkDeliveryService() before it is kept
    deliveryVariantId: input.deliveryVariantId,
    // Step 34a: checked by checkCodCheck() before it is kept
    codCheck: input.codCheck ?? before?.codCheck ?? 'call',
    accountsOn: input.accountsOn ?? before?.accountsOn ?? false,
    onlineChannels: input.onlineChannels ?? before?.onlineChannels ?? [],
    deliverySlots: slotsOf(input.deliverySlots, before?.deliverySlots ?? [], zones),
    slotDays: input.slotDays ?? before?.slotDays ?? SHOP_SLOT_DAYS_DEFAULT,
    secondLanguageOn: input.secondLanguageOn ?? before?.secondLanguageOn ?? false,
  };
}

// The audit's view, as the API's snapshot(): the lists as text
function settingsSnapshot(shop: MockShop) {
  return {
    subdomain: shop.subdomain,
    name: shop.name,
    language: shop.language,
    hotline: shop.hotline,
    address: shop.address,
    seoDescription: shop.seoDescription,
    facebookUrl: shop.facebookUrl,
    instagramUrl: shop.instagramUrl,
    xUrl: shop.xUrl,
    linkedinUrl: shop.linkedinUrl,
    defaultWarehouseId: shop.defaultWarehouseId,
    deliveryZones: shop.deliveryZones.map((zone) => `${zone.name} ${zone.charge}`).join(', '),
    freeDeliveryFrom: shop.freeDeliveryFrom,
    minimumOrder: shop.minimumOrder,
    paymentMethods: shop.paymentMethods.join(', '),
    deliveryVariantId: shop.deliveryVariantId,
    codCheck: shop.codCheck,
    accountsOn: shop.accountsOn,
    // Step 29d.5: as the API's snapshot() writes them
    onlineChannels: shop.onlineChannels.join(', '),
    deliverySlots: shop.deliverySlots
      .map((slot) => {
        const limit = slot.capacity === null ? 'no limit' : `${String(slot.capacity)} a day`;
        return `${slot.from}–${slot.to} ${slot.zoneIds.join(', ')}, closes ${String(slot.cutoffMinutes)} min before, ${limit}`;
      })
      .join('; '),
    slotDays: shop.slotDays,
    secondLanguageOn: shop.secondLanguageOn,
  };
}

function assertSubdomainFree(subdomain: string): void {
  if (OTHER_SHOPS.has(subdomain)) throw fieldProblem('storefront_subdomain_taken', 'subdomain');
}

// Step 34a: as the API's checkCodCheck(): the SMS code is newly picked only where the SMS reach a
// phone
function checkCodCheck(picked: ShopCodCheck | undefined, saved: ShopCodCheck | null): void {
  if (picked !== 'sms_code' || saved === 'sms_code' || !mockCodCalls()) return;
  throw fieldProblem('storefront_sms_code_not_ready', 'codCheck');
}

function assertWarehouse(data: WorkspaceData, id: string | null): void {
  if (id !== null && !activeWarehouse(data, id)) {
    throw fieldProblem('storefront_warehouse_invalid', 'defaultWarehouseId');
  }
}

export function createShop(
  data: WorkspaceData,
  tenantId: string,
  input: CreateStorefrontSettingsInput,
): StorefrontSettings {
  if (data.storefront.shop !== null) throw new MockProblem(409, 'storefront_set_up_already');
  assertWarehouse(data, input.defaultWarehouseId);
  assertSubdomainFree(input.subdomain);
  checkDeliveryService(data, input.deliveryVariantId);
  // Step 27d: Pay online needs the Online payment card ready
  checkOnline(data, input.paymentMethods, []);
  checkCodCheck(input.codCheck, null);
  const shop: MockShop = {
    ...fieldsOf(input, null),
    launchedAt: null,
    // Step 29a: every new shop starts on Classic, as the DB's default does
    design: 'classic',
    version: 1,
    updatedAt: now(),
  };
  data.storefront.shop = shop;
  record(data, 'storefront.created', 'storefront', tenantId, diff({}, settingsSnapshot(shop)));
  return toSettings(data, shop);
}

export function updateShop(
  data: WorkspaceData,
  tenantId: string,
  input: UpdateStorefrontSettingsInput,
): StorefrontSettings {
  const before = data.storefront.shop;
  if (before === null) throw notSetUp();
  checkVersion(before.version, input.version);
  // A launched shop counts its stock somewhere and delivers somewhere
  if (before.launchedAt !== null) {
    if (input.defaultWarehouseId === null) {
      throw fieldProblem('storefront_warehouse_invalid', 'defaultWarehouseId');
    }
    if (input.deliveryZones.length === 0) throw fieldProblem('too_short', 'deliveryZones');
  }
  // Only a new warehouse is checked: the saved one may have been archived since
  if (input.defaultWarehouseId !== before.defaultWarehouseId) {
    assertWarehouse(data, input.defaultWarehouseId);
  }
  if (input.subdomain !== before.subdomain) assertSubdomainFree(input.subdomain);
  checkDeliveryService(data, input.deliveryVariantId);
  checkOnline(data, input.paymentMethods, before.paymentMethods);
  checkCodCheck(input.codCheck, before.codCheck);
  const after: MockShop = {
    ...before,
    ...fieldsOf(input, before),
    version: before.version + 1,
    updatedAt: now(),
  };
  data.storefront.shop = after;
  record(
    data,
    'storefront.updated',
    'storefront',
    tenantId,
    diff(settingsSnapshot(before), settingsSnapshot(after)),
  );
  return toSettings(data, after);
}

export function launchShop(
  data: WorkspaceData,
  tenantId: string,
  version: number,
): StorefrontSettings {
  const before = data.storefront.shop;
  if (before === null) throw notSetUp();
  checkVersion(before.version, version);
  // A second click, or two tabs: open already
  if (before.launchedAt !== null) return toSettings(data, before);
  const ready = readinessOf(data, before);
  if (!ready.warehouse || !ready.zone || !ready.listing) {
    throw new MockProblem(409, 'storefront_launch_not_ready');
  }
  const after: MockShop = {
    ...before,
    launchedAt: now(),
    version: before.version + 1,
    updatedAt: now(),
  };
  data.storefront.shop = after;
  record(
    data,
    'storefront.launched',
    'storefront',
    tenantId,
    diff({ launched: false }, { launched: true }),
  );
  return toSettings(data, after);
}

// ---------------------------------------------------------------------------------------------
// Categories (categories.service.ts)

// position, then name, then id: the shop's order, and never a tie
function byPlace(a: MockCategory, b: MockCategory): number {
  return a.position - b.position || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

export function categoryList(data: WorkspaceData): StorefrontCategory[] {
  return data.storefront.categories.toSorted(byPlace).map((category) => ({
    ...category,
    listingCount: data.storefront.listings.filter((item) => item.categoryId === category.id).length,
  }));
}

function findCategory(data: WorkspaceData, id: string): MockCategory {
  const found = data.storefront.categories.find((category) => category.id === id);
  if (!found) throw notFound();
  return found;
}

function presentCategory(data: WorkspaceData, category: MockCategory): StorefrontCategory {
  const found = categoryList(data).find((item) => item.id === category.id);
  if (!found) throw notFound();
  return found;
}

// The two unique indexes: the slug in the workspace, the name among its siblings (any case)
function assertCategoryFree(
  data: WorkspaceData,
  input: Pick<CreateStorefrontCategoryInput, 'parentId' | 'name' | 'slug'>,
  except?: string,
): void {
  const others = data.storefront.categories.filter((category) => category.id !== except);
  if (others.some((category) => category.slug === input.slug)) {
    throw fieldProblem('storefront_slug_taken', 'slug');
  }
  const name = input.name.toLowerCase();
  if (
    others.some(
      (category) => category.parentId === input.parentId && category.name.toLowerCase() === name,
    )
  ) {
    throw fieldProblem('category_name_taken', 'name');
  }
}

function endOf(data: WorkspaceData, parentId: string | null): number {
  const siblings = data.storefront.categories.filter((category) => category.parentId === parentId);
  return Math.max(0, ...siblings.map((category) => category.position)) + 1;
}

function nameOfParent(data: WorkspaceData, parentId: string | null): string | null {
  if (parentId === null) return null;
  return data.storefront.categories.find((category) => category.id === parentId)?.name ?? null;
}

// The audit's view, as the API's snapshot(): step 29b adds the second name, the icon and the tint
function categorySnapshot(data: WorkspaceData, category: MockCategory) {
  return {
    name: category.name,
    slug: category.slug,
    parent: nameOfParent(data, category.parentId),
    altName: category.altName,
    icon: category.icon,
    tint: category.tint,
    fillsFrom: productCategoryName(data, category.productCategoryId),
  };
}

// Step 32 (categories.service.ts's takeLink): one product category fills one shop category, so
// taking it here moves it from the one that had it, and that one's log says so
function productCategoryName(data: WorkspaceData, id: string | null): string | null {
  return data.catalog.categories.find((category) => category.id === id)?.name ?? null;
}

function takeLink(
  data: WorkspaceData,
  productCategoryId: string | null,
  takerId: string | null,
  field: 'productCategoryId' | 'remember',
): void {
  if (productCategoryId === null) return;
  const name = productCategoryName(data, productCategoryId);
  if (name === null) throw fieldProblem('product_category_invalid', field);
  for (const category of data.storefront.categories) {
    if (category.productCategoryId !== productCategoryId || category.id === takerId) continue;
    category.productCategoryId = null;
    record(
      data,
      'storefront_category.updated',
      'storefront_category',
      category.id,
      diff({ fillsFrom: name }, { fillsFrom: null }),
    );
  }
}

export function createCategory(
  data: WorkspaceData,
  input: CreateStorefrontCategoryInput,
): StorefrontCategory {
  if (input.parentId !== null && !data.storefront.categories.some((c) => c.id === input.parentId)) {
    throw fieldProblem('category_parent_invalid', 'parentId');
  }
  assertCategoryFree(data, input);
  takeLink(data, input.productCategoryId, null, 'productCategoryId');
  const category: MockCategory = {
    id: crypto.randomUUID(),
    parentId: input.parentId,
    slug: input.slug,
    name: input.name.normalize('NFC'),
    position: endOf(data, input.parentId),
    // Step 29b: the schema made '' none and the second name NFC
    altName: input.altName,
    icon: input.icon,
    tint: input.tint,
    productCategoryId: input.productCategoryId,
    version: 1,
    updatedAt: now(),
  };
  data.storefront.categories.push(category);
  record(
    data,
    'storefront_category.created',
    'storefront_category',
    category.id,
    diff({}, categorySnapshot(data, category)),
  );
  return presentCategory(data, category);
}

export function updateCategory(
  data: WorkspaceData,
  id: string,
  input: UpdateStorefrontCategoryInput,
): StorefrontCategory {
  const before = findCategory(data, id);
  checkVersion(before.version, input.version);
  const moved = input.parentId !== before.parentId;
  if (moved && input.parentId !== null) {
    if (!data.storefront.categories.some((category) => category.id === input.parentId)) {
      throw fieldProblem('category_parent_invalid', 'parentId');
    }
    // Up from the new parent: meeting the category itself means it would go under itself
    for (let at: string | null = input.parentId; at !== null;) {
      if (at === id) throw fieldProblem('category_parent_loop', 'parentId');
      at = data.storefront.categories.find((category) => category.id === at)?.parentId ?? null;
    }
  }
  assertCategoryFree(data, input, id);
  // Step 32: not sent keeps the link, as the API does
  const productCategoryId = input.productCategoryId ?? null;
  const keepLink = input.productCategoryId === undefined;
  if (!keepLink) takeLink(data, productCategoryId, id, 'productCategoryId');
  const after: MockCategory = {
    ...before,
    parentId: input.parentId,
    slug: input.slug,
    name: input.name.normalize('NFC'),
    // A new parent: the end of its list, with everything under it coming along
    position: moved ? endOf(data, input.parentId) : before.position,
    altName: input.altName,
    icon: input.icon,
    tint: input.tint,
    productCategoryId: keepLink ? before.productCategoryId : productCategoryId,
    version: before.version + 1,
    updatedAt: now(),
  };
  data.storefront.categories = data.storefront.categories.map((category) =>
    category.id === id ? after : category,
  );
  record(
    data,
    'storefront_category.updated',
    'storefront_category',
    id,
    diff(categorySnapshot(data, before), categorySnapshot(data, after)),
  );
  return presentCategory(data, after);
}

// A swap with the sibling above or below. The siblings are numbered 1, 2, 3… in their order first,
// so two equal positions still swap; a row whose number changes gets a new version
export function moveCategory(
  data: WorkspaceData,
  id: string,
  direction: 'up' | 'down',
  version: number,
): StorefrontCategory[] {
  const category = findCategory(data, id);
  checkVersion(category.version, version);
  const siblings = data.storefront.categories
    .filter((item) => item.parentId === category.parentId)
    .toSorted(byPlace);
  const from = siblings.findIndex((item) => item.id === id);
  const to = direction === 'up' ? from - 1 : from + 1;
  const neighbour = siblings[to];
  // Already first or last: nothing to do
  if (neighbour === undefined) return categoryList(data);
  const order = siblings.map((item) => item.id);
  order[from] = neighbour.id;
  order[to] = id;
  const positions = new Map(order.map((rowId, index) => [rowId, index + 1]));
  data.storefront.categories = data.storefront.categories.map((item) => {
    const position = positions.get(item.id);
    if (position === undefined || position === item.position) return item;
    return { ...item, position, version: item.version + 1, updatedAt: now() };
  });
  record(
    data,
    'storefront_category.moved',
    'storefront_category',
    id,
    diff({ position: from + 1 }, { position: to + 1 }),
  );
  return categoryList(data);
}

export function removeCategory(data: WorkspaceData, id: string, version: number): void {
  const before = findCategory(data, id);
  checkVersion(before.version, version);
  // The two foreign keys the API maps to these codes
  if (data.storefront.categories.some((category) => category.parentId === id)) {
    throw new MockProblem(409, 'category_has_children');
  }
  if (data.storefront.listings.some((listing) => listing.categoryId === id)) {
    throw new MockProblem(409, 'storefront_category_in_use');
  }
  data.storefront.categories = data.storefront.categories.filter((category) => category.id !== id);
  record(
    data,
    'storefront_category.deleted',
    'storefront_category',
    id,
    diff({ name: before.name, slug: before.slug }, { name: null, slug: null }),
  );
}

// ---------------------------------------------------------------------------------------------
// Photos (images.service.ts and the image job)

export function startUpload(data: WorkspaceData, input: CreateStorefrontUploadInput): string {
  const id = crypto.randomUUID();
  data.storefront.photos.set(id, {
    id,
    contentType: input.contentType,
    sizeBytes: input.sizeBytes,
    url: null,
    outcome: null,
    readyAt: null,
  });
  return id;
}

// What the job would find in the file: whether it decodes, and its size against the limits. The
// browser decodes it (createImageBitmap), so a real photo is ready and a broken file fails, as with
// sharp. EXIF turns are not looked at: the mock never writes the shop's sizes
async function inspect(blob: Blob): Promise<NonNullable<MockPhoto['outcome']>> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    return { kind: 'failed', code: 'storefront_image_unreadable' };
  }
  const { width, height } = bitmap;
  bitmap.close();
  if (width * height > STOREFRONT_IMAGE_MAX_PIXELS) {
    return { kind: 'failed', code: 'storefront_image_too_many_pixels' };
  }
  if (Math.min(width, height) < STOREFRONT_IMAGE_MIN_SIDE) {
    return { kind: 'failed', code: 'storefront_image_too_small' };
  }
  return { kind: 'ready', width, height };
}

// The PUT to storage. false = no such upload in this workspace (the handler answers 404)
export async function receivePhoto(data: WorkspaceData, id: string, blob: Blob): Promise<boolean> {
  const photo = data.storefront.photos.get(id);
  if (!photo) return false;
  photo.url = URL.createObjectURL(blob);
  photo.outcome = await inspect(blob);
  return true;
}

function photoOf(data: WorkspaceData, id: string): MockPhoto {
  const photo = data.storefront.photos.get(id);
  if (!photo) throw notFound();
  return photo;
}

function stateOf(photo: MockPhoto): StorefrontUpload {
  const { id } = photo;
  if (photo.readyAt === null) return { id, status: 'uploading' };
  if (Date.now() < photo.readyAt || photo.outcome === null || photo.url === null) {
    return { id, status: 'processing' };
  }
  return photo.outcome.kind === 'ready'
    ? {
        id,
        status: 'ready',
        url: photo.url,
        width: photo.outcome.width,
        height: photo.outcome.height,
      }
    : { id, status: 'failed', code: photo.outcome.code };
}

// "complete": the file must be there. A second confirm starts nothing new (the API's
// ON CONFLICT DO NOTHING on the job's row)
export function completeUpload(data: WorkspaceData, id: string): StorefrontUpload {
  const photo = photoOf(data, id);
  if (photo.url === null) throw new MockProblem(409, 'upload_incomplete');
  photo.readyAt ??= Date.now() + MOCK_PREPARE_MS;
  return stateOf(photo);
}

export function uploadState(data: WorkspaceData, id: string): StorefrontUpload {
  return stateOf(photoOf(data, id));
}

export function isReady(data: WorkspaceData, id: string): boolean {
  const photo = data.storefront.photos.get(id);
  return photo !== undefined && stateOf(photo).status === 'ready';
}

// A saved photo as the editor shows it: the file's address. A seeded photo has a drawn one. Step 26h:
// a banner's pictures and the logo too
export function viewOf(data: WorkspaceData, image: StorefrontImage): StorefrontImageView {
  return { ...image, url: data.storefront.photos.get(image.id)?.url ?? PLACEHOLDER };
}

// ---------------------------------------------------------------------------------------------
// Listings (listings.service.ts)

type ListingQuery = z.output<typeof storefrontListingQuerySchema>;
type CandidateQuery = z.output<typeof storefrontCandidateQuerySchema>;

function optionsText(values: readonly string[]): string {
  return values.join(' · ');
}

// Step 43: the pack a listing sells, or null for the base unit
function packOf(data: WorkspaceData, listing: MockListing) {
  if (listing.unitId === null) return null;
  const { product } = sold(data, listing);
  const pack = product.units.find((item) => item.unitId === listing.unitId);
  if (pack === undefined) throw new Error(`The listing ${listing.slug} sells a pack that is gone`);
  return pack;
}

function unitOf(data: WorkspaceData, id: string) {
  const unit = data.catalog.units.find((item) => item.id === id);
  if (unit === undefined) throw new Error(`Unit ${id} is missing`);
  return unit;
}

// What the product asks for one of the listing's unit
function productPrice(data: WorkspaceData, listing: MockListing): string | null {
  const { product, variant } = sold(data, listing);
  return priceOfUnit(product, variant, listing.unitId);
}

// Something of the base unit, or a whole pack
function stockOf(data: WorkspaceData, listing: MockListing): boolean | null {
  const { variantId } = listing;
  const warehouseId = data.storefront.shop?.defaultWarehouseId ?? null;
  if (warehouseId === null) return null;
  const onHand = balancesOf(data.stock).byPlace.get(`${warehouseId}|${variantId}`) ?? '0';
  const factor = packOf(data, listing)?.factor;
  return (
    compareQuantity(onHand, '0') > 0 &&
    (factor === undefined || compareQuantity(onHand, toBaseQuantity('1', factor, 4)) >= 0)
  );
}

function sold(data: WorkspaceData, listing: MockListing) {
  const found = findVariant(data, listing.variantId);
  if (!found) throw new Error(`The listing ${listing.slug} sells a variant the catalog lost`);
  return found;
}

function regularOf(data: WorkspaceData, listing: MockListing): string | null {
  return listing.priceOverride ?? productPrice(data, listing);
}

function categoryName(data: WorkspaceData, id: string): string {
  return data.storefront.categories.find((category) => category.id === id)?.name ?? '';
}

export function toSummary(data: WorkspaceData, listing: MockListing): StorefrontListingSummary {
  const [first] = listing.images;
  const regular = regularOf(data, listing);
  const priced = regular === null ? null : listingPricing(regular, listing.sale, new Date());
  return {
    id: listing.id,
    slug: listing.slug,
    name: listing.name,
    packSize: listing.packSize,
    sku: sold(data, listing).variant.sku,
    categoryId: listing.categoryId,
    categoryName: categoryName(data, listing.categoryId),
    image: first === undefined ? null : viewOf(data, first),
    price: priced?.price ?? null,
    compareAtPrice: priced?.compareAtPrice ?? null,
    inStock: stockOf(data, listing),
    status: listing.publishedAt === null ? 'draft' : 'published',
    publishedAt: listing.publishedAt,
    version: listing.version,
    updatedAt: listing.updatedAt,
  };
}

function toListing(data: WorkspaceData, listing: MockListing): StorefrontListing {
  const shop = data.storefront.shop;
  if (shop === null) throw notSetUp();
  const { product, variant } = sold(data, listing);
  const pack = packOf(data, listing);
  return {
    id: listing.id,
    product: {
      id: product.id,
      name: product.name,
      status: product.archivedAt !== null || variant.archivedAt !== null ? 'archived' : 'active',
    },
    variant: {
      id: variant.id,
      sku: variant.sku,
      name: optionsText(variant.optionValues),
      salePrice: productPrice(data, listing),
    },
    pack:
      pack === null
        ? null
        : {
            unitId: pack.unitId,
            unitCode: unitOf(data, pack.unitId).code,
            unitName: unitOf(data, pack.unitId).name,
            factor: plainQuantity(pack.factor),
            baseUnitCode: unitOf(data, product.baseUnitId).code,
          },
    categoryId: listing.categoryId,
    slug: listing.slug,
    name: listing.name,
    packSize: listing.packSize,
    altName: listing.altName,
    priceOverride: listing.priceOverride,
    sale: listing.sale,
    badges: listing.badges,
    images: listing.images.map((image) => viewOf(data, image)),
    descriptionSections: listing.descriptionSections,
    seoTitle: listing.seoTitle,
    seoDescription: listing.seoDescription,
    inStock: stockOf(data, listing),
    status: listing.publishedAt === null ? 'draft' : 'published',
    publishedAt: listing.publishedAt,
    shopUrl: shopUrl(shop.subdomain, `/p/${listing.slug}`),
    version: listing.version,
    updatedAt: listing.updatedAt,
  };
}

function findListing(data: WorkspaceData, id: string): MockListing {
  const found = data.storefront.listings.find((listing) => listing.id === id);
  if (!found) throw notFound();
  return found;
}

// The sort keys of the API's ORDERS: the first 60 characters of the name, without case, then id
function nameKey(listing: MockListing): string {
  return listing.name.toLowerCase().slice(0, 60);
}

const SORTS = {
  '-updated': (a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id),
  name: (a, b) =>
    nameKey(a) < nameKey(b) ? -1 : nameKey(a) > nameKey(b) ? 1 : a.id.localeCompare(b.id),
  '-name': (a, b) =>
    nameKey(a) < nameKey(b) ? 1 : nameKey(a) > nameKey(b) ? -1 : b.id.localeCompare(a.id),
} satisfies Record<ListingQuery['sort'], (a: MockListing, b: MockListing) => number>;

export function listingPage(
  data: WorkspaceData,
  query: ListingQuery,
): { items: StorefrontListingSummary[]; nextCursor: string | null } {
  const search = query.search?.normalize('NFC').toLowerCase() ?? '';
  const found = data.storefront.listings.filter((listing) => {
    if (query.status === 'published' && listing.publishedAt === null) return false;
    if (query.status === 'draft' && listing.publishedAt !== null) return false;
    if (query.categoryId !== undefined && listing.categoryId !== query.categoryId) return false;
    if (search === '') return true;
    return (
      listing.name.toLowerCase().includes(search) ||
      listing.slug.includes(search) ||
      sold(data, listing).variant.sku.toLowerCase().includes(search)
    );
  });
  const page = pageOf(found.toSorted(SORTS[query.sort]), query);
  return {
    items: page.items.map((listing) => toSummary(data, listing)),
    nextCursor: page.nextCursor,
  };
}

// A pack the shop can sell: more than one base unit, a whole number of them (the API's
// SELLABLE_PACK, for the mock's base units)
function sellable(factor: string): boolean {
  return Number(factor) > 1 && Number.isInteger(Number(factor));
}

// "Add to shop"'s search: active goods not in the shop yet, by name or SKU, A to Z
export function candidatePage(
  data: WorkspaceData,
  query: CandidateQuery,
): { items: StorefrontCandidate[]; nextCursor: string | null } {
  const search = query.search?.normalize('NFC').toLowerCase() ?? '';
  const listed = new Set(
    data.storefront.listings.map((listing) => `${listing.variantId}|${listing.unitId ?? ''}`),
  );
  // Each with its sort key, the API's: the first 60 characters of the product's name, then the id
  const found: { key: string; candidate: StorefrontCandidate }[] = [];
  for (const product of data.catalog.products) {
    if (product.type !== 'goods' || product.archivedAt !== null) continue;
    const named = search === '' || product.name.toLowerCase().includes(search);
    for (const variant of product.variants) {
      if (variant.archivedAt !== null) continue;
      // Step 43: the base unit, then the packs, only what is not in the shop yet
      const base = unitOf(data, product.baseUnitId);
      const unitChoices = [
        { id: null, code: base.code, name: base.name, factor: '1', price: variant.salePrice },
        ...product.units
          .filter((pack) => sellable(pack.factor))
          .map((pack) => ({
            id: pack.unitId,
            code: unitOf(data, pack.unitId).code,
            name: unitOf(data, pack.unitId).name,
            factor: plainQuantity(pack.factor),
            price: priceOfUnit(product, variant, pack.unitId),
          })),
      ].filter((unit) => !listed.has(`${variant.id}|${unit.id ?? ''}`));
      if (unitChoices.length === 0) continue;
      if (!named && !variant.sku.toLowerCase().includes(search)) continue;
      found.push({
        key: product.name.toLowerCase().slice(0, 60),
        candidate: {
          variantId: variant.id,
          productId: product.id,
          name: [product.name, optionsText(variant.optionValues)].filter(Boolean).join(' · '),
          sku: variant.sku,
          salePrice: variant.salePrice,
          units: unitChoices,
          baseUnitCode: base.code,
        },
      });
    }
  }
  found.sort((a, b) =>
    a.key < b.key
      ? -1
      : a.key > b.key
        ? 1
        : a.candidate.variantId.localeCompare(b.candidate.variantId),
  );
  const page = pageOf(found, query);
  return { items: page.items.map((item) => item.candidate), nextCursor: page.nextCursor };
}

function listingSnapshot(listing: MockListing) {
  const sale = listing.sale;
  return {
    name: listing.name,
    slug: listing.slug,
    packSize: listing.packSize,
    altName: listing.altName,
    categoryId: listing.categoryId,
    priceOverride: listing.priceOverride,
    sale:
      sale === null
        ? null
        : [
            sale.kind,
            sale.value,
            sale.startsAt === null ? '-' : new Date(sale.startsAt).toISOString(),
            sale.endsAt === null ? '-' : new Date(sale.endsAt).toISOString(),
          ].join(' '),
    badges: listing.badges.join(', '),
    images: listing.images.map((image) => image.id).join(', '),
    sections: listing.descriptionSections.length,
    seoTitle: listing.seoTitle,
    seoDescription: listing.seoDescription,
  };
}

// slug-from-name, then the SKU's, then "listing"; the first of slug, slug-2, slug-3… free
function freeSlug(data: WorkspaceData, name: string, sku: string): string {
  const base = slugFromName(name) || slugFromName(sku) || 'listing';
  const taken = new Set(data.storefront.listings.map((listing) => listing.slug));
  for (let n = 1; ; n += 1) {
    const suffix = n === 1 ? '' : `-${String(n)}`;
    const slug = `${base.slice(0, STOREFRONT_SLUG_MAX - suffix.length).replace(/-+$/, '')}${suffix}`;
    if (!taken.has(slug)) return slug;
  }
}

export function createListing(
  data: WorkspaceData,
  input: CreateStorefrontListingInput,
): StorefrontListing {
  if (data.storefront.shop === null) throw notSetUp();
  const found = findVariant(data, input.variantId);
  // A service, like another workspace's variant, is "not found"
  if (found?.product.type !== 'goods') throw fieldProblem('required', 'variantId');
  if (found.product.archivedAt !== null || found.variant.archivedAt !== null) {
    throw fieldProblem('storefront_variant_archived', 'variantId');
  }
  if (!data.storefront.categories.some((category) => category.id === input.categoryId)) {
    throw fieldProblem('storefront_category_invalid', 'categoryId');
  }
  const pack = found.product.units.find((item) => item.unitId === input.unitId);
  if (input.unitId !== null && (pack === undefined || !sellable(pack.factor))) {
    throw fieldProblem('storefront_pack_invalid', 'unitId');
  }
  if (
    data.storefront.listings.some(
      (listing) => listing.variantId === input.variantId && listing.unitId === input.unitId,
    )
  ) {
    throw fieldProblem('storefront_variant_listed', 'variantId');
  }
  const listing = insertDraft(data, found, input.categoryId, pack ?? null);
  record(
    data,
    'storefront_listing.created',
    'storefront_listing',
    listing.id,
    diff({}, { ...listingSnapshot(listing), variant: found.variant.sku }),
  );
  return toListing(data, listing);
}

// Step 32: one draft, for the single add and the bulk one
function insertDraft(
  data: WorkspaceData,
  { product, variant }: NonNullable<ReturnType<typeof findVariant>>,
  categoryId: string,
  pack: { unitId: string; factor: string } | null = null,
): MockListing {
  const name = listingNameOf(product.name, variant.optionValues);
  const packUnit = pack === null ? null : unitOf(data, pack.unitId).name;
  const keptKey = `${variant.id}|${pack?.unitId ?? ''}`;
  const kept = data.storefront.keptListings.get(keptKey);
  data.storefront.keptListings.delete(keptKey);
  const listing: MockListing = {
    id: crypto.randomUUID(),
    productId: product.id,
    variantId: variant.id,
    unitId: pack?.unitId ?? null,
    categoryId,
    slug: freeSlug(data, packUnit === null ? name : `${name} ${packUnit}`, variant.sku),
    name,
    packSize:
      pack === null || packUnit === null
        ? ''
        : `${packUnit} (${plainQuantity(pack.factor)} ${unitOf(data, product.baseUnitId).code})`,
    altName: null,
    priceOverride: null,
    sale: null,
    badges: [],
    images: kept?.images ?? [],
    descriptionSections: kept?.descriptionSections ?? [],
    seoTitle: null,
    seoDescription: null,
    publishedAt: null,
    version: 1,
    updatedAt: now(),
  };
  data.storefront.listings.push(listing);
  return listing;
}

// ---------------------------------------------------------------------------------------------
// Step 32: many products at once (bulk.service.ts, and the listings' publishMany)

// The variants a bulk add would take: active goods, not in the shop yet
function newVariantsOf(data: WorkspaceData, productId: string) {
  const product = data.catalog.products.find((item) => item.id === productId);
  if (product?.type !== 'goods' || product.archivedAt !== null) return [];
  const listed = new Set(
    data.storefront.listings.flatMap((item) => (item.unitId === null ? [item.variantId] : [])),
  );
  return product.variants
    .filter((variant) => variant.archivedAt === null && !listed.has(variant.id))
    .map((variant) => ({ product, variant }));
}

export function productStatusOf(
  data: WorkspaceData,
  ids: readonly string[],
): StorefrontProductStatus[] {
  return [...new Set(ids)].flatMap((id) => {
    const listings = data.storefront.listings.filter(
      (listing) => listing.productId === id && sold(data, listing).variant.archivedAt === null,
    );
    const published = listings.filter((listing) => listing.publishedAt !== null);
    const first = published[0] ?? listings[0];
    if (first === undefined) return [];
    return [
      {
        id,
        published: published.length,
        drafts: listings.length - published.length,
        listingId: first.id,
      },
    ];
  });
}

// The remembered link, else the same name (case and spaces around it ignored; the top level first)
function suggestionOf(
  data: WorkspaceData,
  productCategoryId: string | null,
): StorefrontBulkPreviewItem['suggestion'] {
  const name = productCategoryName(data, productCategoryId)?.trim().toLowerCase();
  if (name === undefined) return null;
  const { categories } = data.storefront;
  const linked = categories.find((item) => item.productCategoryId === productCategoryId);
  if (linked) return { categoryId: linked.id, how: 'remembered' };
  const [named] = categories
    .filter((item) => item.name.trim().toLowerCase() === name)
    .sort((a, b) => Number(a.parentId !== null) - Number(b.parentId !== null) || byPlace(a, b));
  return named ? { categoryId: named.id, how: 'same_name' } : null;
}

export function bulkPreviewOf(
  data: WorkspaceData,
  ids: readonly string[],
): StorefrontBulkPreviewItem[] {
  const asked = new Set(ids);
  return data.catalog.products
    .filter((product) => asked.has(product.id))
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .map((product) => {
      const category = productCategoryName(data, product.categoryId);
      return {
        productId: product.id,
        name: product.name,
        productCategory:
          product.categoryId === null || category === null
            ? null
            : { id: product.categoryId, name: category },
        newVariants: newVariantsOf(data, product.id).length,
        listedVariants: data.storefront.listings.filter((item) => item.productId === product.id)
          .length,
        suggestion: suggestionOf(data, product.categoryId),
      };
    });
}

export function createListings(
  data: WorkspaceData,
  input: StorefrontBulkCreateInput,
): StorefrontBulkCreated {
  if (data.storefront.shop === null) throw notSetUp();
  const known = new Set(data.storefront.categories.map((category) => category.id));
  if ([...input.items, ...input.remember].some((item) => !known.has(item.categoryId))) {
    throw fieldProblem('storefront_category_invalid', 'items');
  }
  const categoryOf = new Map(input.items.map((item) => [item.productId, item.categoryId]));
  const listedBefore = data.storefront.listings.filter((item) =>
    categoryOf.has(item.productId),
  ).length;
  const variants = [...categoryOf].flatMap(([productId, categoryId]) =>
    newVariantsOf(data, productId).map((found) => ({ found, categoryId })),
  );
  if (variants.length > MAX_BULK_VARIANTS) throw fieldProblem('too_many', 'items');
  const made = variants.map(({ found, categoryId }) => insertDraft(data, found, categoryId));
  for (const link of input.remember) {
    const category = findCategory(data, link.categoryId);
    if (category.productCategoryId === link.productCategoryId) continue;
    const before = productCategoryName(data, category.productCategoryId);
    takeLink(data, link.productCategoryId, category.id, 'remember');
    category.productCategoryId = link.productCategoryId;
    record(
      data,
      'storefront_category.updated',
      'storefront_category',
      category.id,
      diff({ fillsFrom: before }, { fillsFrom: productCategoryName(data, link.productCategoryId) }),
    );
  }
  const [first] = made;
  if (first) {
    record(
      data,
      'storefront_listing.bulk_created',
      'storefront_listing',
      first.id,
      diff(
        {},
        {
          products: categoryOf.size,
          drafts: made.length,
          listingIds: made.map((listing) => listing.id).join(', '),
        },
      ),
    );
  }
  return { created: made.length, skipped: listedBefore };
}

// The API's publishBlocker(), for one draft
function publishBlocker(
  data: WorkspaceData,
  listing: MockListing,
): Exclude<StorefrontPublishSkip, 'changed'> | null {
  const { product, variant } = sold(data, listing);
  if (product.archivedAt !== null || variant.archivedAt !== null) return 'archived';
  if (listing.images.length === 0) return 'needs_photo';
  return regularOf(data, listing) === null ? 'needs_price' : null;
}

export function publishListings(
  data: WorkspaceData,
  items: StorefrontBulkPublishInput['items'],
): StorefrontBulkPublished {
  if (data.storefront.shop === null) throw notSetUp();
  const answer: StorefrontBulkPublished = { published: [], skipped: [] };
  for (const item of items) {
    const listing = data.storefront.listings.find((candidate) => candidate.id === item.id);
    if (!listing) continue;
    const reason =
      listing.publishedAt !== null
        ? null
        : listing.version === item.version
          ? publishBlocker(data, listing)
          : 'changed';
    if (reason !== null) {
      answer.skipped.push({ id: listing.id, reason });
      continue;
    }
    setPublished(data, listing.id, listing.version, true);
    answer.published.push(listing.id);
  }
  return answer;
}

export function listingOf(data: WorkspaceData, id: string): StorefrontListing {
  if (data.storefront.shop === null) throw notSetUp();
  return toListing(data, findListing(data, id));
}

// The sale's value as the table gives it back: a percent as typed, an amount with 4 decimals
function saleToKeep(sale: StorefrontSale | null): StorefrontSale | null {
  if (sale === null) return null;
  const dates = {
    startsAt: sale.startsAt === null ? null : new Date(sale.startsAt).toISOString(),
    endsAt: sale.endsAt === null ? null : new Date(sale.endsAt).toISOString(),
  };
  return sale.kind === 'percent'
    ? { kind: 'percent', value: sale.value, ...dates }
    : { kind: sale.kind, value: money(sale.value), ...dates };
}

export function updateListing(
  data: WorkspaceData,
  id: string,
  input: UpdateStorefrontListingInput,
): StorefrontListing {
  if (data.storefront.shop === null) throw notSetUp();
  const before = findListing(data, id);
  checkVersion(before.version, input.version);
  if (
    input.categoryId !== before.categoryId &&
    !data.storefront.categories.some((category) => category.id === input.categoryId)
  ) {
    throw fieldProblem('storefront_category_invalid', 'categoryId');
  }
  // Every new photo is this workspace's and ready; the saved ones are not asked again
  const saved = new Set(before.images.map((image) => image.id));
  const fieldErrors: Record<string, ErrorCode[]> = {};
  input.images.forEach((image, index) => {
    if (!saved.has(image.id) && !isReady(data, image.id)) {
      fieldErrors[`images.${String(index)}`] = ['storefront_image_not_ready'];
    }
  });
  if (Object.keys(fieldErrors).length > 0) {
    throw new MockProblem(409, 'storefront_image_not_ready', fieldErrors);
  }
  const published = before.publishedAt !== null;
  if (published && input.images.length === 0) {
    throw fieldProblem('storefront_listing_needs_photo', 'images');
  }
  const regular = input.priceOverride ?? sold(data, before).variant.salePrice;
  if (published && regular === null)
    throw fieldProblem('storefront_listing_no_price', 'priceOverride');
  if (input.sale !== null) {
    if (regular === null) throw fieldProblem('storefront_listing_no_price', 'priceOverride');
    // Checked without its dates: a sale that starts next week must already be lower
    const priced = listingPricing(
      regular,
      { ...input.sale, startsAt: null, endsAt: null },
      new Date(),
    );
    if (priced.compareAtPrice === null)
      throw fieldProblem('storefront_sale_not_lower', 'sale.value');
  }
  if (
    data.storefront.listings.some((listing) => listing.id !== id && listing.slug === input.slug)
  ) {
    throw fieldProblem('storefront_slug_taken', 'slug');
  }
  const after: MockListing = {
    ...before,
    name: input.name.normalize('NFC'),
    slug: input.slug,
    packSize: input.packSize,
    altName: input.altName,
    categoryId: input.categoryId,
    priceOverride: ownPriceOf(data, before, input.priceOverride),
    sale: saleToKeep(input.sale),
    badges: input.badges,
    images: input.images,
    descriptionSections: input.descriptionSections,
    seoTitle: input.seoTitle,
    seoDescription: input.seoDescription,
    version: before.version + 1,
    updatedAt: now(),
  };
  data.storefront.listings = data.storefront.listings.map((listing) =>
    listing.id === id ? after : listing,
  );
  record(
    data,
    'storefront_listing.updated',
    'storefront_listing',
    id,
    diff(listingSnapshot(before), listingSnapshot(after)),
  );
  return toListing(data, after);
}

export function setPublished(
  data: WorkspaceData,
  id: string,
  version: number,
  on: boolean,
): StorefrontListing {
  if (data.storefront.shop === null) throw notSetUp();
  const before = findListing(data, id);
  checkVersion(before.version, version);
  // Already so (a second click, two tabs)
  if ((before.publishedAt !== null) === on) return toListing(data, before);
  if (on) {
    const blocker = publishBlocker(data, before);
    if (blocker === 'archived') throw new MockProblem(409, 'storefront_variant_archived');
    if (blocker === 'needs_photo') throw new MockProblem(409, 'storefront_listing_needs_photo');
    if (blocker === 'needs_price') throw new MockProblem(409, 'storefront_listing_no_price');
  }
  const after: MockListing = {
    ...before,
    publishedAt: on ? now() : null,
    version: before.version + 1,
    updatedAt: now(),
  };
  data.storefront.listings = data.storefront.listings.map((listing) =>
    listing.id === id ? after : listing,
  );
  record(
    data,
    on ? 'storefront_listing.published' : 'storefront_listing.unpublished',
    'storefront_listing',
    id,
    diff({ published: !on }, { published: on }),
  );
  return toListing(data, after);
}

// The API's followProductInShop: a saved product's new name and price on its listings
export function followProductInShop(data: WorkspaceData, before: Product, after: Product): void {
  data.storefront.listings = data.storefront.listings.map((listing) => {
    const was = before.variants.find((variant) => variant.id === listing.variantId);
    const is = after.variants.find((variant) => variant.id === listing.variantId);
    if (was === undefined || is === undefined) return listing;
    const next = followProduct(
      listing,
      {
        productName: before.name,
        optionValues: was.optionValues,
        salePrice: priceOfUnit(before, was, listing.unitId),
      },
      {
        productName: after.name,
        optionValues: is.optionValues,
        salePrice: priceOfUnit(after, is, listing.unitId),
      },
    );
    return sameListing(listing, next)
      ? listing
      : { ...listing, ...next, version: listing.version + 1, updatedAt: now() };
  });
}

function ownPriceOf(data: WorkspaceData, listing: MockListing, typed: string | null) {
  const own = ownPrice(typed, productPrice(data, listing));
  return own === null ? null : money(own);
}

export function removeListing(data: WorkspaceData, id: string, version: number): void {
  const before = findListing(data, id);
  checkVersion(before.version, version);
  const { images, descriptionSections } = before;
  if (images.length > 0 || descriptionSections.length > 0) {
    data.storefront.keptListings.set(`${before.variantId}|${before.unitId ?? ''}`, {
      images,
      descriptionSections,
    });
  }
  data.storefront.listings = data.storefront.listings.filter((listing) => listing.id !== id);
  // Step 26h: it leaves every collection too (storefront_collection_items' FK cascades). The
  // collection's version stays: the database changes no collection row
  for (const collection of data.storefront.collections) {
    collection.listingIds = collection.listingIds.filter((listingId) => listingId !== id);
  }
  record(
    data,
    'storefront_listing.deleted',
    'storefront_listing',
    id,
    diff({ name: before.name, slug: before.slug }, { name: null, slug: null }),
  );
}
