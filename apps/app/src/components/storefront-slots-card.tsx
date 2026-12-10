import { Clock01Icon, Delete02Icon, PlusSignIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  SHOP_SLOT_DAYS_MAX,
  SHOP_SLOTS_MAX,
  type StorefrontSettingsFormValues,
  type UpdateStorefrontSettingsInput,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  CheckboxGroup,
  FormAlert,
  IconButton,
  SelectField,
  TextField,
} from '@omnivo/ui';
import {
  type Control,
  Controller,
  type FieldErrors,
  useFieldArray,
  type UseFormRegister,
  useWatch,
} from 'react-hook-form';

import { rowPath } from '../lib/products';
import { cutoffChoices, SLOT_HOURS, slotHour } from '../lib/storefront-slots';

// Step 29d.5: Shop settings → Delivery times, only when the shop's design draws a slot picker
// (delivery_slots). A slot is a range of whole hours the shop delivers in, for some of its zones,
// closing a while before it starts, with an optional number of orders a day. Part of the settings
// form (one save, one version), not a form of its own: a slot names zones, and a zone deleted in
// the same save must leave the slot in the same request.

type Values = StorefrontSettingsFormValues;

// A new slot: late morning, closing an hour before, for no zone yet (the member ticks them: a slot
// for a courier's zone would promise a time nobody keeps)
const NEW_SLOT = {
  id: null,
  from: '10:00',
  to: '12:00',
  zoneIds: [],
  cutoffMinutes: 60,
  capacity: null,
} satisfies NonNullable<Values['deliverySlots']>[number];

// A number box's text as the form keeps it: empty is no limit (null), anything else a number the
// schema checks (a whole number from 1 to 500)
function capacityOf(value: unknown): number | null {
  return value === '' || value === null || value === undefined ? null : Number(value);
}

export function SlotsCard({
  control,
  register,
  errors,
  zones,
}: {
  control: Control<Values, unknown, UpdateStorefrontSettingsInput>;
  register: UseFormRegister<Values>;
  errors: FieldErrors<Values>;
  // The zones a slot may name: the saved ones still on the page, with the names typed now. A zone
  // added on the page has no id until it is saved, so it is not offered (the API would refuse it)
  zones: readonly { id: string; name: string }[];
}) {
  const { t, format } = useLocale();
  const slots = useFieldArray({ control, name: 'deliverySlots' });
  // The cut-off select adds a saved value it does not list, so it reads each slot's value
  const cutoffs = useWatch({ control, name: 'deliverySlots' }) ?? [];
  const hourOptions = SLOT_HOURS.map((hour) => ({ value: hour, label: slotHour(hour, format) }));
  const dayOptions = Array.from({ length: SHOP_SLOT_DAYS_MAX }, (_, index) => ({
    value: String(index + 1),
    label: t('storefront.slots.days', {
      count: index + 1,
      formatted: format.number(index + 1),
    }),
  }));
  const zoneOptions = zones.map((zone) => ({ value: zone.id, label: zone.name }));
  // "When it starts", "2 hours before", "30 minutes before"
  const cutoffLabel = (minutes: number) =>
    minutes === 0
      ? t('storefront.slots.cutoffStart')
      : minutes % 60 === 0
        ? t('storefront.slots.cutoffHours', {
            count: minutes / 60,
            formatted: format.number(minutes / 60),
          })
        : t('storefront.slots.cutoffMinutes', {
            count: minutes,
            formatted: format.number(minutes),
          });

  return (
    <Card>
      <CardHeader title={t('storefront.slots.title')} subtitle={t('storefront.slots.subtitle')} />
      <div className="grid gap-5 p-5">
        <SelectField
          label={t('storefront.slots.slotDays')}
          icon={Clock01Icon}
          hint={t('storefront.slots.slotDaysHint')}
          options={dayOptions}
          {...register('slotDays', { setValueAs: Number })}
          error={errors.slotDays?.message}
        />
        {zones.length === 0 && (
          <p className="text-body-sm text-ink-2">{t('storefront.slots.noZones')}</p>
        )}
        {slots.fields.length === 0 && zones.length > 0 && (
          <p className="text-body-sm text-ink-2">{t('storefront.slots.none')}</p>
        )}
        {slots.fields.map((slot, index) => {
          const number = index + 1;
          const saved = cutoffs[index]?.cutoffMinutes ?? NEW_SLOT.cutoffMinutes;
          const cutoffOptions = cutoffChoices(saved).map((minutes) => ({
            value: String(minutes),
            label: cutoffLabel(minutes),
          }));
          const slotErrors = errors.deliverySlots?.[index];
          return (
            <div
              key={slot.id}
              role="group"
              aria-label={t('storefront.slots.number', { number })}
              className="grid gap-4 rounded-control border border-line p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-label font-medium text-ink-2">
                  {t('storefront.slots.number', { number })}
                </span>
                <IconButton
                  icon={Delete02Icon}
                  label={t('storefront.slots.remove', { number })}
                  onClick={() => {
                    slots.remove(index);
                  }}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2 sm:gap-x-4">
                <SelectField
                  label={t('storefront.slots.from')}
                  options={hourOptions}
                  {...register(rowPath('deliverySlots', index, 'from'))}
                  error={slotErrors?.from?.message}
                />
                <SelectField
                  label={t('storefront.slots.to')}
                  options={hourOptions}
                  {...register(rowPath('deliverySlots', index, 'to'))}
                  error={slotErrors?.to?.message}
                />
                <SelectField
                  label={t('storefront.slots.closes')}
                  options={cutoffOptions}
                  {...register(rowPath('deliverySlots', index, 'cutoffMinutes'), {
                    setValueAs: Number,
                  })}
                  error={slotErrors?.cutoffMinutes?.message}
                />
                <TextField
                  label={t('storefront.slots.capacity')}
                  optional
                  type="number"
                  inputMode="numeric"
                  min={1}
                  hint={t('storefront.slots.capacityHint')}
                  {...register(rowPath('deliverySlots', index, 'capacity'), {
                    setValueAs: capacityOf,
                  })}
                  error={slotErrors?.capacity?.message}
                />
              </div>
              <Controller
                control={control}
                name={rowPath('deliverySlots', index, 'zoneIds')}
                render={({ field }) => (
                  <CheckboxGroup
                    legend={t('storefront.slots.zones')}
                    options={zoneOptions}
                    // The path runs through an optional array, so the type allows undefined
                    value={field.value ?? []}
                    onChange={(next) => {
                      field.onChange(next);
                    }}
                    hint={t('storefront.slots.zonesHint')}
                    error={slotErrors?.zoneIds?.message}
                  />
                )}
              />
            </div>
          );
        })}
        {errors.deliverySlots?.root?.message !== undefined && (
          <FormAlert message={errors.deliverySlots.root.message} />
        )}
        {zones.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              disabled={slots.fields.length >= SHOP_SLOTS_MAX}
              onClick={() => {
                slots.append({ ...NEW_SLOT, zoneIds: [] });
              }}
            >
              <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
              {t('storefront.slots.add')}
            </Button>
            <span className="text-label text-ink-3">
              {t('storefront.slots.max', { max: format.number(SHOP_SLOTS_MAX) })}
            </span>
          </div>
        )}
      </div>
    </Card>
  );
}
