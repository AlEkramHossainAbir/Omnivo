import { Controller, Headers } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../../common/http/endpoint.js';
import { ChatChannelsService } from './channels.service.js';
import { ChatWebhooks } from './chat-webhooks.js';
import { ChatConversationsService } from './conversations.service.js';

type Routes = typeof routes.chat;
type Input<K extends keyof Routes> = RouteInput<Routes[K]>;
type Answer<K extends keyof Routes> = Promise<RouteResponse<Routes[K]>>;

// Step 44a: the Telegram card, the Inbox and the webhook. Permissions are in the contract
@Controller()
export class ChatController {
  constructor(
    private readonly channels: ChatChannelsService,
    private readonly conversations: ChatConversationsService,
    private readonly webhooks: ChatWebhooks,
  ) {}

  @Endpoint(routes.chat.getChannel)
  getChannel(): Answer<'getChannel'> {
    return this.channels.card();
  }

  @Endpoint(routes.chat.createTelegram)
  createTelegram({ body }: Input<'createTelegram'>): Answer<'createTelegram'> {
    return this.channels.connect(body);
  }

  @Endpoint(routes.chat.updateChannel)
  updateChannel({ params, body }: Input<'updateChannel'>): Answer<'updateChannel'> {
    return this.channels.update(params.id, body);
  }

  @Endpoint(routes.chat.updateAssistant)
  updateAssistant({ params, body }: Input<'updateAssistant'>): Answer<'updateAssistant'> {
    return this.channels.updateAssistant(params.id, body);
  }

  @Endpoint(routes.chat.checkChannel)
  checkChannel({ params }: Input<'checkChannel'>): Answer<'checkChannel'> {
    return this.channels.check(params.id);
  }

  @Endpoint(routes.chat.disconnectChannel)
  disconnectChannel({ params, body }: Input<'disconnectChannel'>): Answer<'disconnectChannel'> {
    return this.channels.disconnect(params.id, body.version);
  }

  @Endpoint(routes.chat.list)
  list({ query }: Input<'list'>): Answer<'list'> {
    return this.conversations.list(query);
  }

  @Endpoint(routes.chat.count)
  count(): Answer<'count'> {
    return this.conversations.count();
  }

  @Endpoint(routes.chat.get)
  get({ params }: Input<'get'>): Answer<'get'> {
    return this.conversations.get(params.id);
  }

  @Endpoint(routes.chat.messages)
  messages({ params, query }: Input<'messages'>): Answer<'messages'> {
    return this.conversations.messages(params.id, query.limit, query.cursor);
  }

  @Endpoint(routes.chat.send)
  send({ params, body }: Input<'send'>): Answer<'send'> {
    return this.conversations.send(params.id, body);
  }

  @Endpoint(routes.chat.resend)
  resend({ params }: Input<'resend'>): Answer<'resend'> {
    return this.conversations.resend(params.id, params.messageId);
  }

  @Endpoint(routes.chat.assign)
  assign({ params, body }: Input<'assign'>): Answer<'assign'> {
    return this.conversations.assign(params.id, body.to);
  }

  @Endpoint(routes.chat.setStatus)
  setStatus({ params, body }: Input<'setStatus'>): Answer<'setStatus'> {
    return this.conversations.setStatus(params.id, body.status);
  }

  @Endpoint(routes.chat.telegramWebhook)
  async telegramWebhook(
    { params, body }: Input<'telegramWebhook'>,
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
  ): Answer<'telegramWebhook'> {
    await this.webhooks.receive('telegram', params.id, secret, body);
    return { ok: true };
  }
}
