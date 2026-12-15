import { Controller, Header } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../../common/http/endpoint.js';
import { ShopClient } from '../shop-client.decorator.js';
import { ShopHost } from '../shop-host.decorator.js';
import { ShopAccountService } from './shop-account.service.js';

type Routes = typeof routes.publicShopAccount;

// Step 35a: the shoppers' accounts. Only the shop's server may call these (auth: 'shop', checked by
// ShopKeyGuard), and every answer is no-store: it is one person's.
@Controller()
export class ShopAccountController {
  constructor(private readonly accounts: ShopAccountService) {}

  @Endpoint(routes.publicShopAccount.requestCode)
  @Header('Cache-Control', 'no-store')
  requestCode(
    { body }: RouteInput<Routes['requestCode']>,
    @ShopHost() host: string | undefined,
    @ShopClient() client: string,
  ): Promise<RouteResponse<Routes['requestCode']>> {
    return this.accounts.requestCode(host, client, body);
  }

  @Endpoint(routes.publicShopAccount.signIn)
  @Header('Cache-Control', 'no-store')
  signIn(
    { body }: RouteInput<Routes['signIn']>,
    @ShopHost() host: string | undefined,
  ): Promise<RouteResponse<Routes['signIn']>> {
    return this.accounts.signIn(host, body);
  }

  @Endpoint(routes.publicShopAccount.signOut)
  @Header('Cache-Control', 'no-store')
  signOut(
    { body }: RouteInput<Routes['signOut']>,
    @ShopHost() host: string | undefined,
  ): Promise<RouteResponse<Routes['signOut']>> {
    return this.accounts.signOut(host, body.session);
  }

  @Endpoint(routes.publicShopAccount.account)
  @Header('Cache-Control', 'no-store')
  account(
    { body }: RouteInput<Routes['account']>,
    @ShopHost() host: string | undefined,
  ): Promise<RouteResponse<Routes['account']>> {
    return this.accounts.account(host, body.session);
  }

  @Endpoint(routes.publicShopAccount.updateAccount)
  @Header('Cache-Control', 'no-store')
  updateAccount(
    { body }: RouteInput<Routes['updateAccount']>,
    @ShopHost() host: string | undefined,
  ): Promise<RouteResponse<Routes['updateAccount']>> {
    return this.accounts.update(host, body.session, body);
  }

  @Endpoint(routes.publicShopAccount.saveAddress)
  @Header('Cache-Control', 'no-store')
  saveAddress(
    { body }: RouteInput<Routes['saveAddress']>,
    @ShopHost() host: string | undefined,
  ): Promise<RouteResponse<Routes['saveAddress']>> {
    return this.accounts.saveAddress(host, body.session, body);
  }

  @Endpoint(routes.publicShopAccount.deleteAddress)
  @Header('Cache-Control', 'no-store')
  deleteAddress(
    { body }: RouteInput<Routes['deleteAddress']>,
    @ShopHost() host: string | undefined,
  ): Promise<RouteResponse<Routes['deleteAddress']>> {
    return this.accounts.deleteAddress(host, body.session, body.id);
  }

  @Endpoint(routes.publicShopAccount.orders)
  @Header('Cache-Control', 'no-store')
  orders(
    { body }: RouteInput<Routes['orders']>,
    @ShopHost() host: string | undefined,
  ): Promise<RouteResponse<Routes['orders']>> {
    return this.accounts.orders(host, body.session, body.cursor);
  }

  @Endpoint(routes.publicShopAccount.order)
  @Header('Cache-Control', 'no-store')
  order(
    { body }: RouteInput<Routes['order']>,
    @ShopHost() host: string | undefined,
  ): Promise<RouteResponse<Routes['order']>> {
    return this.accounts.order(host, body.session, body.orderNo);
  }

  @Endpoint(routes.publicShopAccount.addOrder)
  @Header('Cache-Control', 'no-store')
  addOrder(
    { body }: RouteInput<Routes['addOrder']>,
    @ShopHost() host: string | undefined,
    @ShopClient() client: string,
  ): Promise<RouteResponse<Routes['addOrder']>> {
    return this.accounts.addOrder(host, client, body.session, body);
  }

  @Endpoint(routes.publicShopAccount.saved)
  @Header('Cache-Control', 'no-store')
  saved(
    { body }: RouteInput<Routes['saved']>,
    @ShopHost() host: string | undefined,
  ): Promise<RouteResponse<Routes['saved']>> {
    return this.accounts.saved(host, body.session, body);
  }

  @Endpoint(routes.publicShopAccount.deleteAccount)
  @Header('Cache-Control', 'no-store')
  deleteAccount(
    { body }: RouteInput<Routes['deleteAccount']>,
    @ShopHost() host: string | undefined,
  ): Promise<RouteResponse<Routes['deleteAccount']>> {
    return this.accounts.deleteAccount(host, body.session);
  }
}
