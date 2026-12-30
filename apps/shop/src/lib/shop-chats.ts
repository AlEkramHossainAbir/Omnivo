import { TelegramIcon } from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';
import type { ChatProvider, PublicShop } from '@omnivo/contracts';

import type { ShopLocale } from './locale';

// Step 45: the bots the shop links to, as every design draws them: the address, the icon and the
// words. A new app (44c) does not compile without its icon here and its words in shop.chat.*
const CHAT_ICONS: Record<ChatProvider, IconSvgElement> = {
  telegram: TelegramIcon,
};

export function shopChats(shop: PublicShop, t: ShopLocale['t']) {
  return shop.chats.map((chat) => ({
    url: chat.url,
    icon: CHAT_ICONS[chat.provider],
    label: t(`shop.chat.${chat.provider}`),
  }));
}
