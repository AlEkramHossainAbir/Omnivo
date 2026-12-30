import { BubbleChatAddIcon } from '@hugeicons/core-free-icons';
import { useLocale } from '@omnivo/i18n';
import { Button, EmptyState, PageHeader } from '@omnivo/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import { PlanLockedNotice } from '../components/plan-parts';
import { StorefrontOffline } from '../components/storefront-parts';
import { TelegramCard } from '../components/storefront-telegram-card';
import { usePlanFeature } from '../lib/plan';
import { storefrontSetupQuery } from '../lib/storefront';
import { useOnline } from '../lib/use-online';
import { useTenantId } from '../lib/workspace';

// Where the shop's chats come from (storefront.manage). Connecting is here, answering is in the one
// Inbox for every channel. Telegram's card was on Shop settings before; 44c's WhatsApp gets its card
// under it. No card for a channel that does not work yet
export function StorefrontChannelsPage() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const tenantId = useTenantId();
  const online = useOnline();
  // A bot connected before still works and can be disconnected; only connecting one is closed
  const planOn = usePlanFeature('feature.storefront');
  const setup = useQuery({ ...storefrontSetupQuery(tenantId), enabled: online });

  return (
    <div className="grid max-w-[880px] grid-cols-1 gap-5">
      <PageHeader
        title={t('storefront.chatChannels.title')}
        description={t('storefront.chatChannels.description')}
      />
      {!planOn && <PlanLockedNotice feature="feature.storefront" />}
      {!online && <StorefrontOffline />}
      {online && setup.isError && (
        <p className="text-body-sm text-crit">{t('storefront.settings.loadFailed')}</p>
      )}
      {/* The card's old rule: a bot answers for a shop, so there is a shop first */}
      {online && setup.data?.shop === null && (
        <EmptyState
          icon={BubbleChatAddIcon}
          title={t('storefront.chatChannels.notSetUpTitle')}
          description={t('storefront.chatChannels.notSetUpBody')}
          action={
            <Button
              onClick={() => {
                void navigate({ to: '/storefront/settings' });
              }}
            >
              {t('storefront.pages.goToSettings')}
            </Button>
          }
        />
      )}
      {online && setup.data?.shop != null && <TelegramCard />}
    </div>
  );
}
