import type { ShippingConfig } from '../config.js';
import type { CourierAdapters } from './courier.js';
import { FakeCourier } from './fake-courier.js';
import { FakePhoneHistory } from './fake-phone-history.js';
import type { PhoneHistoryReader } from './phone-history.js';
import { SteadfastAdapter } from './steadfast-adapter.js';
import { SteadfastPanel } from './steadfast-panel.js';

// Step 28a: the adapters of this process, by COURIER_MODE (config.ts). Its own file, like 27d's
// create-gateway.ts, so the classes can import courier.ts without a circle. The API's InfraModule
// and the WorkerModule both provide it as COURIERS; a test puts its own in its place
export function createCouriers(config: ShippingConfig): CourierAdapters {
  if (config.mode === 'fake') return { steadfast: new FakeCourier() };
  return { steadfast: new SteadfastAdapter() };
}

// Step 39: the panel reader of this process, by COURIER_MODE, like the adapters. Fake mode never
// calls steadfast.com.bd, so CI and the demo never sign in anywhere. Only the API provides it: the
// check runs in a request (P4), never in the worker
export function createPhoneHistory(config: ShippingConfig): PhoneHistoryReader {
  return config.mode === 'fake' ? new FakePhoneHistory() : new SteadfastPanel();
}
