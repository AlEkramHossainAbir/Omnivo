import { publicShopAccountRoutes as routes } from '@omnivo/contracts';

import { SHOP_ACCOUNT_REFUSALS, type AccountResult, type ShopAccountSource } from '../types';
import { answerOf, must } from './api-answers';
import type { ShopApi, ShopApiResult } from './shop-api';

// Step 35a: the shoppers' accounts from the ERP's API. Every route is a POST with the session in its
// body, so nothing here is ever kept by the answer cache (shop-api.ts keeps GET answers only)
export function createApiAccounts(api: ShopApi): ShopAccountSource {
  function answer<T>(result: ShopApiResult<T>, what: string): AccountResult<T> {
    return answerOf(result, SHOP_ACCOUNT_REFUSALS, what);
  }

  return {
    requestCode: async (request, address) =>
      answer(
        await api.post(routes.requestCode, request, { clientAddress: address }),
        'account code',
      ),
    signIn: async (request) => answer(await api.post(routes.signIn, request), 'account sign-in'),
    async signOut(session) {
      must(await api.post(routes.signOut, { session }), 'account sign-out');
    },
    view: async (session) => answer(await api.post(routes.account, { session }), 'account'),
    update: async (session, change) =>
      answer(await api.post(routes.updateAccount, { ...change, session }), 'account update'),
    saveAddress: async (session, address) =>
      answer(await api.post(routes.saveAddress, { ...address, session }), 'save address'),
    deleteAddress: async (session, id) =>
      answer(await api.post(routes.deleteAddress, { session, id }), 'delete address'),
    async orders(session, cursor) {
      const first = { session };
      const result = await api.post(routes.orders, cursor === null ? first : { session, cursor });
      // A cursor edited by hand starts the list again, as for the shop's lists
      if (!result.ok && result.code === 'invalid_cursor') {
        return answer(await api.post(routes.orders, first), 'account orders');
      }
      return answer(result, 'account orders');
    },
    order: async (session, orderNo) =>
      answer(await api.post(routes.order, { session, orderNo }), 'account order'),
    addOrder: async (session, request, address) =>
      answer(
        await api.post(routes.addOrder, { ...request, session }, { clientAddress: address }),
        'add order',
      ),
    saved: async (session, change) =>
      answer(await api.post(routes.saved, { ...change, session }), 'account saved items'),
    deleteAccount: async (session) =>
      answer(await api.post(routes.deleteAccount, { session }), 'delete account'),
    testCode: null,
  };
}
