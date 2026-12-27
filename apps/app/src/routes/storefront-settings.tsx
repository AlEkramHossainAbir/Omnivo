import {
  Alert02Icon,
  Call02Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  Facebook01Icon,
  Globe02Icon,
  InformationCircleIcon,
  Instagram,
  LanguageSkillIcon,
  Linkedin01Icon,
  Location01Icon,
  MinusSignCircleIcon,
  NewTwitterIcon,
  PlusSignIcon,
  Rocket01Icon,
  SmartPhone01Icon,
  Store01Icon,
  StoreVerified01Icon,
  Tick02Icon,
  WarehouseIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  contractErrorMap,
  routes,
  SHOP_COD_CHECKS,
  SHOP_ONLINE_CHANNELS,
  SHOP_PAYMENT_METHODS,
  type ShopCodCheck,
  STOREFRONT_SEO_DESCRIPTION_MAX,
  STOREFRONT_ZONES_MAX,
  type StorefrontPaymentGateway,
  type StorefrontSettings,
  type StorefrontSettingsFormValues,
  type StorefrontSetup,
  todayIn,
  type UpdateStorefrontSettingsInput,
  updateStorefrontSettingsInputSchema,
} from '@omnivo/contracts';
import { LANGUAGES, useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Checkbox,
  CheckboxGroup,
  Dialog,
  DialogClose,
  DialogContent,
  FormAlert,
  FormField,
  IconButton,
  MoneyInput,
  PageHeader,
  Pill,
  SelectableCardGroup,
  SelectField,
  TextAreaField,
  TextField,
  toast,
} from '@omnivo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Controller, type Path, useFieldArray, useForm } from 'react-hook-form';

import { DocumentNotice } from '../components/document-notice';
import { PlanLockedNotice } from '../components/plan-parts';
import { GatewayCard } from '../components/storefront-gateway-card';
import { SlotsCard } from '../components/storefront-slots-card';
import {
  SaveBar,
  ShopLine,
  StorefrontOffline,
  useStorefrontRefresh,
  ViewShopLink,
} from '../components/storefront-parts';
import { ApiRequestError, call } from '../lib/api';
import { applyApiError } from '../lib/field-errors';
import { usePlanFeature } from '../lib/plan';
import { rowPath } from '../lib/products';
import { warehousesQuery } from '../lib/queries';
import { plainAmount, storefrontPaymentSetupQuery, storefrontSetupQuery } from '../lib/storefront';
import { useDesignHas } from '../lib/storefront-design';
import { useOnline } from '../lib/use-online';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 29f.6 (G1): the "Your own domain" card, a lazy chunk of its own like Shop appearance's
// Design card. It brings storefront-domain.ts's zod calls and its own words; a shop not set up
// never loads it
const DomainCard = lazy(async () => ({
  default: (await import('../components/storefront-domain-card')).DomainCard,
}));

// Step 44a (C1): the Telegram bot's card, lazy for the same reason
const TelegramCard = lazy(async () => ({
  default: (await import('../components/storefront-telegram-card')).TelegramCard,
}));

// Step 26g: the shop's settings (decision 1). Before the first save there is no shop: the form
// starts from the workspace's own details and its button says "Set up the shop" (POST). After it,
// the same form saves with the version (PUT). Beside it, the launch checklist until the shop is
// open, then the "The shop is open" card. Online only, like the whole menu.

// Step 29d.5: here, not in lib/storefront.ts. Shop appearance loads that file too, and a shared
// file's code goes into a chunk every page that imports it loads: Appearance's chunk is at its
// budget (165 KB)
// The form starts from the saved shop, or before the first save from what the API suggests (the
// workspace's slug, name, phone and address). version 1 for a new shop passes the update schema;
// the create route never reads it (the page strips it)
function settingsFormValues(
  setup: StorefrontSetup,
  language: 'en' | 'bn',
): StorefrontSettingsFormValues {
  const shop = setup.shop;
  if (shop === null) {
    return {
      subdomain: setup.suggested.subdomain,
      name: setup.suggested.name,
      language,
      hotline: setup.suggested.hotline,
      address: setup.suggested.address,
      // Step 36b: none yet; the shop writes its own sentence
      seoDescription: '',
      facebookUrl: '',
      instagramUrl: '',
      xUrl: '',
      linkedinUrl: '',
      defaultWarehouseId: '',
      // One empty zone to start from: no shop opens without one, and an empty row says what to type
      deliveryZones: [{ id: null, name: '', charge: '' }],
      freeDeliveryFrom: '',
      minimumOrder: '',
      paymentMethods: ['cod'],
      // Step 34a (S5): the staff call, which needs no SMS
      codCheck: 'call',
      // Step 35a (decision A3): off until the owner ticks it
      accountsOn: false,
      // Step 27b (decision 4): none picked; the first order with a charge makes "Delivery charge"
      deliveryVariantId: '',
      version: 1,
    };
  }
  return {
    subdomain: shop.subdomain,
    name: shop.name,
    language: shop.language,
    hotline: shop.hotline,
    address: shop.address,
    seoDescription: shop.seoDescription ?? '',
    facebookUrl: shop.facebookUrl ?? '',
    instagramUrl: shop.instagramUrl ?? '',
    xUrl: shop.xUrl ?? '',
    linkedinUrl: shop.linkedinUrl ?? '',
    defaultWarehouseId: shop.defaultWarehouseId ?? '',
    deliveryZones: shop.deliveryZones.map((zone) => ({
      id: zone.id,
      name: zone.name,
      charge: plainAmount(zone.charge),
    })),
    freeDeliveryFrom: plainAmount(shop.freeDeliveryFrom ?? ''),
    minimumOrder: plainAmount(shop.minimumOrder ?? ''),
    paymentMethods: shop.paymentMethods,
    codCheck: shop.codCheck,
    accountsOn: shop.accountsOn,
    // null (none picked yet) is the select's empty choice, ''
    deliveryVariantId: shop.deliveryVariantId ?? '',
    // Step 29d.5: what is saved, whatever the design. Shop settings sends each one back only when
    // its editor shows (designFieldsOf), so a Classic shop's save leaves them out and the API keeps
    // them
    onlineChannels: shop.onlineChannels,
    deliverySlots: shop.deliverySlots.map((slot) => ({ ...slot })),
    slotDays: shop.slotDays,
    secondLanguageOn: shop.secondLanguageOn,
    version: shop.version,
  };
}

// Step 34a: the pictures of the three ways to check a Cash on Delivery order
const COD_CHECK_ICONS = {
  call: Call02Icon,
  sms_code: SmartPhone01Icon,
  none: MinusSignCircleIcon,
} as const satisfies Record<ShopCodCheck, IconSvgElement>;

type SettingsValues = ReturnType<typeof settingsFormValues>;

const FORM_ID = 'storefront-settings';
const TOP_FIELDS = updateStorefrontSettingsInputSchema.keyof().options;

// The API names a zone's box in its field errors ("deliveryZones.1.name"), so the form knows those
// paths too, for as many zones as there are. Step 29d.5: and a slot's ("deliverySlots.0.zoneIds",
// storefront_slot_zone_unknown when a zone it names went in another tab)
function fieldNames(zoneCount: number, slotCount: number): Path<SettingsValues>[] {
  const zones = Array.from({ length: zoneCount }, (_, index) => [
    rowPath('deliveryZones', index, 'name'),
    rowPath('deliveryZones', index, 'charge'),
  ]).flat();
  const slots = Array.from({ length: slotCount }, (_, index) => [
    rowPath('deliverySlots', index, 'from'),
    rowPath('deliverySlots', index, 'to'),
    rowPath('deliverySlots', index, 'zoneIds'),
    rowPath('deliverySlots', index, 'cutoffMinutes'),
    rowPath('deliverySlots', index, 'capacity'),
  ]).flat();
  return [...TOP_FIELDS, ...zones, ...slots];
}

type DesignFields = 'onlineChannels' | 'deliverySlots' | 'slotDays' | 'secondLanguageOn';

// Step 29d.5: the save's body without the fields whose editor the page did not show. Left out
// means "keep what is saved" (settingsFieldsSchema), so a Classic shop's save is the same body as
// before 29d, and a zone deleted there drops out of the saved slots on the server (keptSlots)
// instead of being refused on a slot nobody on the page can see
function designFieldsOf<T extends Partial<Record<DesignFields, unknown>>>(
  values: T,
  shows: { channels: boolean; slots: boolean; language: boolean },
): Omit<T, DesignFields> & Partial<Pick<T, DesignFields>> {
  const { onlineChannels, deliverySlots, slotDays, secondLanguageOn, ...rest } = values;
  return {
    ...rest,
    ...(shows.channels && { onlineChannels }),
    ...(shows.slots && { deliverySlots, slotDays }),
    ...(shows.language && { secondLanguageOn }),
  };
}
// Here, not in lib/storefront.ts: Shop appearance loads that file too, and its chunk is at its
// budget

function SettingsForm({
  setup,
  onlineReady,
  onSaved,
  onDirtyChange,
}: {
  setup: StorefrontSetup;
  // Step 27d (decision 4): whether the Online payment card is saved with both accounts. Until it
  // is, "Pay online" cannot be ticked (the API refuses it too: storefront_online_not_ready)
  onlineReady: boolean;
  onSaved: (saved: StorefrontSettings) => void;
  // The checklist beside the form waits while the form has changes
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t, language } = useLocale();
  const tenantId = useTenantId();
  const shop = setup.shop;
  const warehouses = useQuery(warehousesQuery(tenantId, 'active')).data;
  const [moving, setMoving] = useState<UpdateStorefrontSettingsInput | null>(null);
  // Step 29d.5: the design's extras, each only when the shop's design draws it (decision E2: the
  // API ignores them otherwise, so a box here would change nothing the shopper sees)
  const shows = {
    channels: useDesignHas('online_channels'),
    slots: useDesignHas('delivery_slots'),
    language: useDesignHas('language_switch'),
  };
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    getValues,
    setValue,
    watch,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(updateStorefrontSettingsInputSchema, { error: contractErrorMap }),
    defaultValues: settingsFormValues(setup, language),
  });
  const zones = useFieldArray({ control, name: 'deliveryZones' });
  const subdomain = watch('subdomain');
  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const save = async (values: UpdateStorefrontSettingsInput) => {
    try {
      // The first save makes the shop: the create body has no version (its schema has none).
      // Step 29d.5: an extra whose editor is hidden is left out, so the API keeps what is saved
      const { version, ...fields } = designFieldsOf(values, shows);
      const saved = shop
        ? await call(routes.storefront.updateSettings, { body: { ...fields, version } })
        : await call(routes.storefront.createSettings, { body: fields });
      reset(settingsFormValues({ ...setup, shop: saved }, language));
      toast(t(shop ? 'storefront.settings.updated' : 'storefront.settings.created'));
      onSaved(saved);
    } catch (error) {
      applyApiError(
        error,
        fieldNames(values.deliveryZones.length, values.deliverySlots?.length ?? 0),
        setError,
      );
    }
  };

  // Decision 3: an open shop's new address breaks every link to the old one, so the save asks
  // first. The dialog holds the parsed values and saves them on "Change the address"
  const onSubmit = handleSubmit(async (values) => {
    if (shop?.launchedAt != null && values.subdomain !== shop.subdomain) {
      setMoving(values);
      return;
    }
    await save(values);
  });

  const serverError = errors.root?.server?.message;
  const warehouseOptions = [
    { value: '', label: t('storefront.settings.warehousePlaceholder') },
    ...(warehouses ?? []).map((warehouse) => ({
      value: warehouse.id,
      label: `${warehouse.code} · ${warehouse.name}`,
    })),
  ];
  // Step 27b (decision 4): the active services the delivery charge may be billed as. The API sends
  // the saved one too when it was archived since, so the select never shows a value it has no
  // option for
  const deliveryOptions = [
    { value: '', label: t('storefront.settings.deliveryProductAuto') },
    ...setup.deliveryChoices.map((choice) => ({
      value: choice.variantId,
      label: t('storefront.settings.deliveryProductOption', {
        name: choice.name,
        sku: choice.sku,
      }),
    })),
  ];
  const languageOptions = LANGUAGES.map((item) => ({ value: item.code, label: item.label }));
  // Step 29d.5: the language the switch offers is the one the shop is not in, named in its own
  // script ("বাংলা"), as the language select names it
  const shopLanguage = watch('language');
  const otherLanguage = LANGUAGES.find((item) => item.code !== shopLanguage)?.label ?? '';
  // Step 36b: the language the description is written in, for its hint
  const shopLanguageName = LANGUAGES.find((item) => item.code === shopLanguage)?.label ?? '';
  // Step 36b: the box's counter. What the API keeps is folded first (R5), so this may count a few
  // more than it saves, never fewer: the owner is never told "fits" for a line the API refuses
  const seoDescription = watch('seoDescription') ?? '';
  const secondLanguageOn = watch('secondLanguageOn') === true;
  const ticked = watch('paymentMethods');
  const channelOptions = SHOP_ONLINE_CHANNELS.map((channel) => ({
    value: channel,
    label: t(`storefront.channels.${channel}`),
    // The buttons split Pay online, so they wait for it. A ticked one stays enabled to untick
    disabled: !ticked.includes('online') && !(watch('onlineChannels') ?? []).includes(channel),
  }));
  // The zones a slot may name: saved ones still on the page (a new one has no id yet)
  const slotZones = watch('deliveryZones').flatMap((zone) =>
    zone.id === null ? [] : [{ id: zone.id, name: zone.name.trim() || zone.id }],
  );
  // Step 34a (S5): while the SMS reach no phone, the code is offered only to the shop that has it
  // already (the API refuses a newly picked one too), and the others read why it is missing
  const codCheckOptions = SHOP_COD_CHECKS.filter(
    (check) => check !== 'sms_code' || setup.smsCodeReady || shop?.codCheck === 'sms_code',
  ).map((check) => ({
    value: check,
    icon: COD_CHECK_ICONS[check],
    title: t(`storefront.settings.codChecks.${check}.title`),
    description: t(`storefront.settings.codChecks.${check}.text`),
  }));
  // A box already ticked stays enabled even when the gateway is not ready (an account archived
  // since): the member must be able to untick it. The API checks only a newly ticked one
  const paymentOptions = SHOP_PAYMENT_METHODS.map((method) => ({
    value: method,
    label: t(`storefront.payments.${method}`),
    disabled: method === 'online' && !onlineReady && !ticked.includes('online'),
  }));

  return (
    <form id={FORM_ID} noValidate onSubmit={(event) => void onSubmit(event)} className="grid gap-5">
      {serverError && <FormAlert message={serverError} />}

      <Card>
        <CardHeader title={t('storefront.settings.addressTitle')} />
        <div className="grid gap-5 p-5 sm:grid-cols-2 sm:gap-x-4">
          <div className="sm:col-span-2">
            <TextField
              label={t('storefront.settings.subdomain')}
              icon={Globe02Icon}
              suffix={`.${setup.baseDomain}`}
              autoComplete="off"
              spellCheck={false}
              hint={
                shop?.launchedAt != null
                  ? t('storefront.settings.subdomainLiveHint')
                  : t('storefront.settings.subdomainHint')
              }
              {...register('subdomain')}
              error={errors.subdomain?.message}
            />
          </div>
          <TextField
            label={t('storefront.settings.name')}
            icon={Store01Icon}
            hint={t('storefront.settings.nameHint')}
            {...register('name')}
            error={errors.name?.message}
          />
          <SelectField
            label={t('storefront.settings.language')}
            icon={LanguageSkillIcon}
            hint={t('storefront.settings.languageHint')}
            options={languageOptions}
            {...register('language')}
            error={errors.language?.message}
          />
          {shows.language && (
            <div className="grid gap-1.5 sm:col-span-2">
              <Controller
                control={control}
                name="secondLanguageOn"
                render={({ field }) => (
                  <Checkbox
                    id="storefront-second-language"
                    label={t('storefront.settings.secondLanguage', { language: otherLanguage })}
                    checked={field.value === true}
                    onCheckedChange={(checked) => {
                      field.onChange(checked === true);
                    }}
                  />
                )}
              />
              <p className="pl-[27px] text-label text-ink-3">
                {t('storefront.settings.secondLanguageHint')}
              </p>
            </div>
          )}
          {/* Step 36b (R4): the whole row, under the name and the language it is written in */}
          <div className="sm:col-span-2">
            <TextAreaField
              label={t('storefront.settings.seoDescription')}
              optional
              placeholder={t('storefront.settings.seoDescriptionPlaceholder')}
              hint={[
                t('storefront.settings.seoDescriptionHint'),
                shows.language && secondLanguageOn
                  ? t('storefront.settings.seoDescriptionLanguageHint', {
                      language: shopLanguageName,
                    })
                  : null,
                t('storefront.settings.seoCount', {
                  count: seoDescription.length,
                  max: STOREFRONT_SEO_DESCRIPTION_MAX,
                }),
              ]
                .filter((line) => line !== null)
                .join(' ')}
              {...register('seoDescription')}
              error={errors.seoDescription?.message}
            />
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader
          title={t('storefront.settings.contactTitle')}
          subtitle={t('storefront.settings.contactHint')}
        />
        <div className="grid gap-5 p-5 sm:grid-cols-2 sm:gap-x-4">
          <TextField
            label={t('storefront.settings.hotline')}
            icon={Call02Icon}
            type="tel"
            placeholder={t('storefront.settings.hotlinePlaceholder')}
            hint={t('storefront.settings.hotlineHint')}
            {...register('hotline')}
            error={errors.hotline?.message}
          />
          <TextField
            label={t('storefront.settings.address')}
            icon={Location01Icon}
            placeholder={t('storefront.settings.addressPlaceholder')}
            hint={t('storefront.settings.addressHint')}
            {...register('address')}
            error={errors.address?.message}
          />
        </div>
      </Card>

      <Card>
        <CardHeader
          title={t('storefront.settings.socialTitle')}
          subtitle={t('storefront.settings.socialHint')}
        />
        <div className="grid gap-5 p-5 sm:grid-cols-2 sm:gap-x-4">
          <TextField
            label={t('storefront.settings.facebookUrl')}
            icon={Facebook01Icon}
            optional
            type="url"
            placeholder={t('storefront.settings.facebookPlaceholder')}
            {...register('facebookUrl')}
            error={errors.facebookUrl?.message}
          />
          <TextField
            label={t('storefront.settings.instagramUrl')}
            icon={Instagram}
            optional
            type="url"
            placeholder={t('storefront.settings.instagramPlaceholder')}
            {...register('instagramUrl')}
            error={errors.instagramUrl?.message}
          />
          <TextField
            label={t('storefront.settings.xUrl')}
            icon={NewTwitterIcon}
            optional
            type="url"
            placeholder={t('storefront.settings.xPlaceholder')}
            {...register('xUrl')}
            error={errors.xUrl?.message}
          />
          <TextField
            label={t('storefront.settings.linkedinUrl')}
            icon={Linkedin01Icon}
            optional
            type="url"
            placeholder={t('storefront.settings.linkedinPlaceholder')}
            {...register('linkedinUrl')}
            error={errors.linkedinUrl?.message}
          />
        </div>
      </Card>

      <Card>
        <CardHeader title={t('storefront.settings.deliveryTitle')} />
        <div className="grid gap-5 p-5">
          <SelectField
            label={t('storefront.settings.warehouse')}
            icon={WarehouseIcon}
            hint={t('storefront.settings.warehouseHint')}
            options={warehouseOptions}
            {...register('defaultWarehouseId')}
            error={errors.defaultWarehouseId?.message}
          />
          <fieldset className="grid min-w-0 gap-3">
            <legend className="mb-1.5 text-label font-medium text-ink">
              {t('storefront.settings.zones')}
            </legend>
            <p className="-mt-1.5 text-label text-ink-3">
              {t('storefront.settings.zonesHint', { max: STOREFRONT_ZONES_MAX })}
            </p>
            {zones.fields.length === 0 && (
              <p className="text-body-sm text-ink-2">{t('storefront.settings.noZones')}</p>
            )}
            {zones.fields.map((zone, index) => {
              const number = index + 1;
              return (
                <div
                  key={zone.id}
                  role="group"
                  aria-label={t('storefront.settings.zoneNumber', { number })}
                  // On a phone the remove button sits beside the name; from sm the three share a row
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3 sm:grid-cols-[minmax(0,1fr)_180px_auto]"
                >
                  <TextField
                    label={t('storefront.settings.zoneName')}
                    placeholder={t('storefront.settings.zoneNamePlaceholder')}
                    {...register(rowPath('deliveryZones', index, 'name'))}
                    error={errors.deliveryZones?.[index]?.name?.message}
                  />
                  <div className="col-start-1 row-start-2 sm:col-start-2 sm:row-start-1">
                    <FormField
                      control={control}
                      name={rowPath('deliveryZones', index, 'charge')}
                      label={t('storefront.settings.zoneCharge')}
                    >
                      {(field) => <MoneyInput {...field} />}
                    </FormField>
                  </div>
                  <IconButton
                    icon={Delete02Icon}
                    label={t('storefront.settings.removeZone', { number })}
                    // Lines the icon up with the boxes, under their labels
                    className="mt-[26px] sm:col-start-3"
                    onClick={() => {
                      // Step 29d.5: a deleted zone leaves every slot that named it, so the save
                      // does not send a slot for a zone that is gone (the API would refuse it)
                      const gone = getValues(rowPath('deliveryZones', index, 'id'));
                      zones.remove(index);
                      const slots = getValues('deliverySlots');
                      if (gone !== null && slots !== undefined) {
                        setValue(
                          'deliverySlots',
                          slots.map((slot) => ({
                            ...slot,
                            zoneIds: slot.zoneIds.filter((id) => id !== gone),
                          })),
                          { shouldDirty: true },
                        );
                      }
                    }}
                  />
                </div>
              );
            })}
            <p className="text-label text-ink-3">{t('storefront.settings.zoneChargeHint')}</p>
            {errors.deliveryZones?.root?.message !== undefined && (
              <FormAlert message={errors.deliveryZones.root.message} />
            )}
            <div>
              <Button
                variant="secondary"
                size="sm"
                disabled={zones.fields.length >= STOREFRONT_ZONES_MAX}
                onClick={() => {
                  zones.append({ id: null, name: '', charge: '' });
                }}
              >
                <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
                {t('storefront.settings.addZone')}
              </Button>
            </div>
          </fieldset>
          {/* Step 27b: right under the zones, the charges it bills. Optional: empty, the first
              order with a charge makes "Delivery charge" and saves it here */}
          <SelectField
            label={t('storefront.settings.deliveryProduct')}
            optional
            hint={t('storefront.settings.deliveryProductHint')}
            options={deliveryOptions}
            {...register('deliveryVariantId')}
            error={errors.deliveryVariantId?.message}
          />
          <div className="grid gap-5 sm:grid-cols-2 sm:gap-x-4">
            <FormField
              control={control}
              name="freeDeliveryFrom"
              label={t('storefront.settings.freeDeliveryFrom')}
              optional
              hint={t('storefront.settings.freeDeliveryHint')}
            >
              {(field) => <MoneyInput {...field} value={field.value ?? ''} />}
            </FormField>
            <FormField
              control={control}
              name="minimumOrder"
              label={t('storefront.settings.minimumOrder')}
              optional
              hint={t('storefront.settings.minimumOrderHint')}
            >
              {(field) => <MoneyInput {...field} value={field.value ?? ''} />}
            </FormField>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title={t('storefront.settings.paymentTitle')} />
        <div className="p-5">
          <Controller
            control={control}
            name="paymentMethods"
            render={({ field }) => (
              <CheckboxGroup
                legend={t('storefront.settings.payments')}
                options={paymentOptions}
                value={field.value}
                onChange={(next) => {
                  field.onChange(next);
                }}
                hint={t('storefront.settings.paymentsHint')}
                error={errors.paymentMethods?.message}
              />
            )}
          />
          {!onlineReady && (
            <p className="mt-2 flex items-start gap-1.5 text-label text-ink-3">
              <HugeiconsIcon
                icon={InformationCircleIcon}
                size={15}
                strokeWidth={1.5}
                className="mt-0.5 shrink-0"
              />
              {t('storefront.settings.paymentsOnlineNotReady')}
            </p>
          )}
          {/* Step 34a: only Cash on Delivery needs a check, so it shows only while the shop takes it.
              Hidden, the form still holds the saved one and sends it back unchanged */}
          {ticked.includes('cod') && (
            <div className="mt-5 grid gap-1.5">
              {/* The group's legend is for screen readers; this is the same words on screen */}
              <p aria-hidden="true" className="text-label font-medium text-ink">
                {t('storefront.settings.codCheck')}
              </p>
              <Controller
                control={control}
                name="codCheck"
                render={({ field }) => (
                  <SelectableCardGroup
                    legend={t('storefront.settings.codCheck')}
                    value={field.value ?? 'call'}
                    options={codCheckOptions}
                    onChange={(next: ShopCodCheck) => {
                      field.onChange(next);
                    }}
                  />
                )}
              />
              {errors.codCheck?.message !== undefined && (
                <FormAlert message={errors.codCheck.message} />
              )}
              <p className="text-label text-ink-3">{t('storefront.settings.codCheckHint')}</p>
              {!setup.smsCodeReady &&
                (shop?.codCheck === 'sms_code' ? (
                  <DocumentNotice tone="warn" icon={Alert02Icon}>
                    {t('storefront.settings.smsCodeNotReady')}
                  </DocumentNotice>
                ) : (
                  <p className="text-label text-ink-3">{t('storefront.settings.smsCodeLater')}</p>
                ))}
            </div>
          )}
          {/* Step 29d.5: Pay online as separate buttons, only in a design that draws them */}
          {shows.channels && (
            <div className="mt-5">
              <Controller
                control={control}
                name="onlineChannels"
                render={({ field }) => (
                  <CheckboxGroup
                    legend={t('storefront.settings.channels')}
                    options={channelOptions}
                    value={field.value ?? []}
                    onChange={(next) => {
                      field.onChange(next);
                    }}
                    hint={t('storefront.settings.channelsHint')}
                    error={errors.onlineChannels?.message}
                  />
                )}
              />
            </div>
          )}
        </div>
      </Card>

      {shows.slots && (
        <SlotsCard control={control} register={register} errors={errors} zones={slotZones} />
      )}

      {/* Step 35a: customer accounts. In every design, so never behind `shows` */}
      <Card>
        <CardHeader
          title={t('storefront.settings.accountsTitle')}
          subtitle={t('storefront.settings.accountsText')}
        />
        <div className="grid gap-1.5 p-5">
          <Controller
            control={control}
            name="accountsOn"
            render={({ field }) => (
              <Checkbox
                id="storefront-accounts"
                label={t('storefront.settings.accountsOn')}
                checked={field.value === true}
                onCheckedChange={(checked) => {
                  field.onChange(checked === true);
                }}
              />
            )}
          />
          <p className="pl-[27px] text-label text-ink-3">{t('storefront.settings.accountsHint')}</p>
        </div>
      </Card>

      {shop === null ? (
        <div className="flex justify-end">
          <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
            {isSubmitting ? t('common.saving') : t('storefront.settings.create')}
          </Button>
        </div>
      ) : (
        isDirty && (
          <SaveBar
            formId={FORM_ID}
            saving={isSubmitting}
            onDiscard={() => {
              reset();
            }}
          />
        )
      )}

      <Dialog
        open={moving !== null}
        onOpenChange={(open) => {
          if (!open) setMoving(null);
        }}
      >
        {moving !== null && shop !== null && (
          <DialogContent
            title={t('storefront.settings.moveTitle')}
            footer={
              <>
                <DialogClose asChild>
                  <Button variant="secondary">{t('common.cancel')}</Button>
                </DialogClose>
                <Button
                  disabled={isSubmitting}
                  onClick={() => {
                    const values = moving;
                    setMoving(null);
                    void save(values);
                  }}
                >
                  {t('storefront.settings.moveConfirm')}
                </Button>
              </>
            }
          >
            <p className="text-body-sm text-ink-2">
              {t('storefront.settings.moveBody', {
                from: `${shop.subdomain}.${setup.baseDomain}`,
                to: `${subdomain.trim().toLowerCase()}.${setup.baseDomain}`,
              })}
            </p>
          </DialogContent>
        )}
      </Dialog>
    </form>
  );
}

// The checklist until the shop is open (decision 1). It reads the saved settings (readiness comes
// from the API), so it waits while the form has changes: "Open" would open what is saved, not what
// is on the screen
function LaunchCard({
  shop,
  dirty,
  onLaunched,
}: {
  shop: StorefrontSettings | null;
  dirty: boolean;
  onLaunched: (saved: StorefrontSettings) => void;
}) {
  const { t } = useLocale();
  // Step 24c (decision C9): opening the shop is closed without the shop in the plan; the page's
  // notice says why
  const planOn = usePlanFeature('feature.storefront');
  const [confirming, setConfirming] = useState(false);
  const launch = useMutation({
    mutationFn: (version: number) => call(routes.storefront.launch, { body: { version } }),
    onSuccess: (saved) => {
      setConfirming(false);
      toast(t('storefront.launch.opened', { name: saved.name }));
      onLaunched(saved);
    },
  });
  const ready = shop?.readiness;
  const steps = [
    { key: 'warehouse', done: ready?.warehouse === true, text: t('storefront.launch.warehouse') },
    { key: 'zone', done: ready?.zone === true, text: t('storefront.launch.zone') },
    { key: 'listing', done: ready?.listing === true, text: t('storefront.launch.listing') },
  ] as const;
  const allDone = steps.every((step) => step.done);

  return (
    <Card>
      <CardHeader
        title={t('storefront.launch.title')}
        subtitle={t('storefront.launch.description')}
      />
      <div className="grid gap-4 px-5 pt-3 pb-5">
        <ol className="grid">
          {steps.map((step) => (
            <li
              key={step.key}
              className="flex items-start gap-3 border-t border-line py-3.5 first:border-t-0 first:pt-1"
            >
              <span
                className={
                  step.done
                    ? 'mt-px grid size-[22px] shrink-0 place-items-center rounded-full bg-good-bg text-good'
                    : 'mt-px size-[22px] shrink-0 rounded-full border-[1.5px] border-dashed border-line-strong'
                }
              >
                {step.done && <HugeiconsIcon icon={Tick02Icon} size={13} strokeWidth={2} />}
              </span>
              <span className="grid gap-1">
                <span className={step.done ? 'text-body-sm text-ink' : 'text-body-sm text-ink-2'}>
                  {step.text}
                </span>
                <span className={step.done ? 'text-caption text-good' : 'text-caption text-ink-3'}>
                  {step.done ? t('storefront.launch.done') : t('storefront.launch.notDone')}
                </span>
                {step.key === 'listing' && !step.done && shop !== null && (
                  <Link
                    to="/storefront/listings"
                    className="text-label font-medium text-brand underline-offset-3 hover:underline"
                  >
                    {t('storefront.launch.goToCatalog')}
                  </Link>
                )}
              </span>
            </li>
          ))}
        </ol>
        {(shop === null || dirty) && (
          <p className="text-label text-ink-3">{t('storefront.launch.saveFirst')}</p>
        )}
        {launch.error && (
          <FormAlert
            message={launch.error instanceof ApiRequestError ? launch.error.code : 'unknown_error'}
          />
        )}
        <Button
          variant={allDone ? 'primary' : 'secondary'}
          disabled={shop === null || dirty || !allDone || !planOn}
          className="w-full"
          onClick={() => {
            setConfirming(true);
          }}
        >
          <HugeiconsIcon icon={Rocket01Icon} size={17} strokeWidth={1.5} />
          {t('storefront.launch.open')}
        </Button>
      </div>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        {shop !== null && (
          <DialogContent
            title={t('storefront.launch.confirmTitle', { name: shop.name })}
            footer={
              <>
                <DialogClose asChild>
                  <Button variant="secondary">{t('common.cancel')}</Button>
                </DialogClose>
                <Button
                  disabled={launch.isPending}
                  onClick={() => {
                    launch.mutate(shop.version);
                  }}
                >
                  <HugeiconsIcon icon={Rocket01Icon} size={17} strokeWidth={1.5} />
                  {t('storefront.launch.open')}
                </Button>
              </>
            }
          >
            <p className="text-body-sm text-ink-2">
              {t('storefront.launch.confirmBody', { url: shop.shopUrl })}
            </p>
          </DialogContent>
        )}
      </Dialog>
    </Card>
  );
}

function OpenCard({ shop }: { shop: StorefrontSettings }) {
  const { t, format } = useLocale();
  const timeZone = useTimeZone();
  const day = useMemo(() => {
    if (shop.launchedAt === null) return '';
    // The launch day in the workspace's time zone, as a date (no time: "Open since 12 Nov 2026")
    const iso = todayIn(timeZone, new Date(shop.launchedAt));
    return format.date(new Date(`${iso}T00:00:00`));
  }, [shop.launchedAt, timeZone, format]);
  return (
    <Card>
      <CardHeader title={t('storefront.launch.openTitle')} />
      <div className="grid gap-4 px-5 pt-3 pb-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-good-bg text-good">
            <HugeiconsIcon icon={StoreVerified01Icon} size={20} strokeWidth={1.5} />
          </span>
          <p className="text-body-sm text-ink-2">
            {t('storefront.launch.openSince', { date: day, url: shop.shopUrl })}
          </p>
        </div>
        <Pill tone="good" icon={CheckmarkCircle02Icon}>
          {t('storefront.settings.statusOpen')}
        </Pill>
        <ViewShopLink href={shop.shopUrl} className="w-full" />
      </div>
    </Card>
  );
}

export function StorefrontSettingsPage() {
  const { t } = useLocale();
  // Step 24c (decision C9): an open shop's settings still save without the shop in the plan (its
  // orders go on); setting a shop up, opening it and its first gateway are closed
  const planOn = usePlanFeature('feature.storefront');
  const tenantId = useTenantId();
  const online = useOnline();
  const queryClient = useQueryClient();
  const refresh = useStorefrontRefresh();
  const { data: setup, isError } = useQuery({ ...storefrontSetupQuery(tenantId), enabled: online });
  // Step 27d: the Online payment card, once the shop is set up (decision 51): before that there is
  // no shop to take money for, and the first save has enough boxes of its own
  const payment = useQuery({
    ...storefrontPaymentSetupQuery(tenantId),
    enabled: online && setup?.shop != null,
  });
  // Whether the form has changes, for the checklist (the form reports it)
  const [formDirty, setFormDirty] = useState(false);
  const shop = setup?.shop ?? null;

  const saved = (next: StorefrontSettings) => {
    if (setup) {
      queryClient.setQueryData(storefrontSetupQuery(tenantId).queryKey, { ...setup, shop: next });
    }
    // The catalog's stock column and the checklist depend on the warehouse and the zones
    void refresh();
  };

  const gatewaySaved = (gateway: StorefrontPaymentGateway) => {
    if (payment.data) {
      queryClient.setQueryData(storefrontPaymentSetupQuery(tenantId).queryKey, {
        ...payment.data,
        gateway,
      });
    }
  };

  return (
    <div className="grid max-w-6xl grid-cols-1 gap-5">
      <PageHeader
        title={t('storefront.settings.title')}
        description={
          <>
            {t('storefront.settings.description')}
            {shop !== null && <ShopLine />}
          </>
        }
        actions={shop !== null && <ViewShopLink href={shop.shopUrl} />}
      />
      {!planOn && <PlanLockedNotice feature="feature.storefront" />}
      {!online && <StorefrontOffline />}
      {online && isError && (
        <p className="text-body-sm text-crit">{t('storefront.settings.loadFailed')}</p>
      )}
      {online && setup && (
        <>
          {shop === null && (
            <DocumentNotice tone="neutral">{t('storefront.settings.notSetUp')}</DocumentNotice>
          )}
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            {/* key: a new version (the first save, the launch) starts the form again from it, so
                the next save sends that version */}
            <div className="grid min-w-0 gap-5">
              <SettingsForm
                key={`${tenantId}-${String(shop?.version ?? 0)}`}
                setup={setup}
                onlineReady={payment.data?.gateway?.ready === true}
                onSaved={saved}
                onDirtyChange={setFormDirty}
              />
              {payment.isError && (
                <p className="text-body-sm text-crit">{t('storefront.gateway.loadFailed')}</p>
              )}
              {/* key: a new version (a save, a test) starts the card again from what is saved */}
              {payment.data && (
                <GatewayCard
                  key={`${tenantId}-${String(payment.data.gateway?.version ?? 0)}-${payment.data.gateway?.lastTest?.at ?? ''}`}
                  setup={payment.data}
                  onSaved={gatewaySaved}
                />
              )}
              {/* G4: once the shop is set up, launched or not, so the certificate can be ready on
                  opening day */}
              {shop !== null && (
                <Suspense fallback={null}>
                  <DomainCard />
                  <TelegramCard />
                </Suspense>
              )}
            </div>
            <div className="grid gap-5 lg:sticky lg:top-5">
              {shop?.launchedAt != null ? (
                <OpenCard shop={shop} />
              ) : (
                <LaunchCard shop={shop} dirty={formDirty} onLaunched={saved} />
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
