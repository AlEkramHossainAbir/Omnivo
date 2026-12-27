import {
  AiChat02Icon,
  BubbleChatDoneIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  UserBlock01Icon,
} from '@hugeicons/core-free-icons';
import type { ChatConversation } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Pill } from '@omnivo/ui';

// Step 44a: a chat's one state. brand, not warn, for Waiting: a customer who writes is the shop's
// normal day (the app's pill rule)
export function ChatStatePill({ chat }: { chat: ChatConversation }) {
  const { t } = useLocale();
  if (chat.blocked) {
    return (
      <Pill tone="neutral" icon={UserBlock01Icon}>
        {t('storefront.chat.states.blocked')}
      </Pill>
    );
  }
  if (chat.status === 'closed') {
    return (
      <Pill tone="neutral" icon={BubbleChatDoneIcon}>
        {t('storefront.chat.states.closed')}
      </Pill>
    );
  }
  // Step 44b: before Answered, because the AI may still be writing. withAssistant is false for a
  // chat that waits for a person, so Waiting never hides behind it
  if (chat.withAssistant) {
    return (
      <Pill tone="neutral" icon={AiChat02Icon}>
        {t('storefront.chat.states.assistant')}
      </Pill>
    );
  }
  return chat.needsReply ? (
    <Pill tone="brand" icon={Clock01Icon}>
      {t('storefront.chat.states.waiting')}
    </Pill>
  ) : (
    <Pill tone="good" icon={CheckmarkCircle02Icon}>
      {t('storefront.chat.states.answered')}
    </Pill>
  );
}
