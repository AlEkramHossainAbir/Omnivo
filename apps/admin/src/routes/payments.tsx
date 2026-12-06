import { CreditCardIcon, FilterHorizontalIcon, Search01Icon } from '@hugeicons/core-free-icons';
import {
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PAYMENT_STATUSES,
  type SubscriptionPaymentMethod,
  type SubscriptionPaymentStatus,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DatePicker,
  EmptyState,
  Field,
  type KpiCell,
  KpiStrip,
  PageHeader,
  SelectField,
} from '@omnivo/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo } from 'react';

import { PaymentsTable } from '../components/payments-table';
import { SearchBox } from '../components/search-box';
import { daysInOrder, paymentSummaryQuery, type PaymentsSearch } from '../lib/console';
import { useMoney } from '../lib/plans';

// Step 24d.5 (D8): Payments, platform.payments.read (super admins, Finance and Support). Every
// workspace's payments for its plan, newest first, paged by the server, with the paid ones counted
// above (the KPI strip). Every filter is in the address, so Finance can bookmark "bank transfers
// this month" and Back undoes a filter. A row opens the payment.

function isMethod(value: string): value is SubscriptionPaymentMethod {
  return SUBSCRIPTION_PAYMENT_METHODS.some((method) => method === value);
}

function isStatus(value: string): value is SubscriptionPaymentStatus {
  return SUBSCRIPTION_PAYMENT_STATUSES.some((status) => status === value);
}

export function PaymentsPage() {
  const { t, format } = useLocale();
  const money = useMoney();
  const navigate = useNavigate();
  const search = useSearch({ from: '/console/payments' });
  const ordered = daysInOrder(search);
  // The days in the wrong order: the API would refuse both requests (console_dates_order), so
  // neither is sent, and the line under the boxes says what to change
  const summary = useQuery({ ...paymentSummaryQuery(search), enabled: ordered });

  // replace: each word typed is not a step Back has to walk through
  const filter = (next: PaymentsSearch) => {
    void navigate({ to: '/payments', search: { ...search, ...next }, replace: true });
  };

  // Paid, then each way of paying. "Nothing to pay" moved no money: it says how many, not a sum
  const cells = useMemo((): KpiCell[] => {
    const data = summary.data;
    if (!data) return [];
    const of = (method: SubscriptionPaymentMethod) =>
      data.byMethod.find((row) => row.method === method) ?? { total: '0', count: 0 };
    const sslcommerz = of('sslcommerz');
    const bank = of('bank_transfer');
    const none = of('none');
    return [
      {
        label: t('admin.payments.kpi.paid'),
        value: money(data.paidTotal),
        sub: t('admin.payments.kpi.count', { count: data.paidCount }),
      },
      {
        label: t('admin.payments.methods.sslcommerz'),
        value: money(sslcommerz.total),
        sub: t('admin.payments.kpi.count', { count: sslcommerz.count }),
      },
      {
        label: t('admin.payments.methods.bank_transfer'),
        value: money(bank.total),
        sub: t('admin.payments.kpi.count', { count: bank.count }),
      },
      {
        label: t('admin.payments.methods.none'),
        value: format.number(none.count),
        sub: t('admin.payments.kpi.noMoney'),
      },
    ];
  }, [summary.data, t, money, format]);

  const methodOptions = useMemo(
    () => [
      { value: 'all', label: t('admin.payments.allMethods') },
      ...SUBSCRIPTION_PAYMENT_METHODS.map((method) => ({
        value: method,
        label: t(`admin.payments.methods.${method}`),
      })),
    ],
    [t],
  );
  const statusOptions = useMemo(
    () => [
      { value: 'all', label: t('admin.payments.allStatuses') },
      ...SUBSCRIPTION_PAYMENT_STATUSES.map((status) => ({
        value: status,
        label: t(`admin.paymentStatuses.${status}`),
      })),
    ],
    [t],
  );

  const filtered =
    search.search !== undefined ||
    search.method !== undefined ||
    search.status !== undefined ||
    search.from !== undefined ||
    search.to !== undefined;

  return (
    <div className="grid grid-cols-1 gap-5">
      <PageHeader title={t('admin.payments.title')} description={t('admin.payments.description')} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))]">
        <SearchBox
          label={t('admin.payments.search')}
          placeholder={t('admin.payments.searchPlaceholder')}
          value={search.search ?? ''}
          onSearch={(next) => {
            filter({ search: next === '' ? undefined : next });
          }}
        />
        <SelectField
          label={t('admin.payments.method')}
          icon={FilterHorizontalIcon}
          options={methodOptions}
          value={search.method ?? 'all'}
          onChange={(event) => {
            const value = event.target.value;
            filter({ method: isMethod(value) ? value : undefined });
          }}
        />
        <SelectField
          label={t('admin.payments.status')}
          icon={FilterHorizontalIcon}
          options={statusOptions}
          value={search.status ?? 'all'}
          onChange={(event) => {
            const value = event.target.value;
            filter({ status: isStatus(value) ? value : undefined });
          }}
        />
        {/* The day a payment was made, in Omnivo's own day (Dhaka), both days included */}
        <Field id="payments-from" label={t('admin.payments.from')} optional>
          <DatePicker
            id="payments-from"
            value={search.from ?? ''}
            onChange={(value) => {
              filter({ from: value === '' ? undefined : value });
            }}
          />
        </Field>
        <Field
          id="payments-to"
          label={t('admin.payments.to')}
          optional
          error={ordered ? undefined : 'console_dates_order'}
        >
          <DatePicker
            id="payments-to"
            value={search.to ?? ''}
            invalid={!ordered}
            aria-describedby={ordered ? undefined : 'payments-to-error'}
            onChange={(value) => {
              filter({ to: value === '' ? undefined : value });
            }}
          />
        </Field>
      </div>

      {ordered && summary.data && <KpiStrip cells={cells} />}

      {ordered && (
        <PaymentsTable
          filters={search}
          withWorkspace
          empty={
            <EmptyState
              icon={filtered ? Search01Icon : CreditCardIcon}
              title={t(
                filtered ? 'admin.payments.emptyFilteredTitle' : 'admin.payments.emptyTitle',
              )}
              description={t(
                filtered ? 'admin.payments.emptyFiltered' : 'admin.payments.emptyBody',
              )}
              action={
                filtered && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      void navigate({ to: '/payments', search: {} });
                    }}
                  >
                    {t('admin.payments.showAll')}
                  </Button>
                )
              }
            />
          }
        />
      )}
    </div>
  );
}
