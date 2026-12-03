// Two kinds of module. The pages of the app import the reads (queries, records, state, problems),
// the outbox's saves (outbox, overlay, prices; step 18b), the key's code (crypto, keys; step 19b),
// the POS's register and sale (pos; step 20a), its shift and carts (shift, carts; step 20b), its
// returns (returns; step 20c), the Overview's kept answer (dashboard; step 21a), the workspace's
// kept plan (plan; step 24c) and the types: none of them loads Dexie at run time, so a page that
// searches customers or a form that saves offline stays small. The code that opens the database
// and syncs (database, copy, apply, push, engine, live, device) brings Dexie, and the app loads it
// once, lazily, after sign-in. `sideEffects: false` in package.json lets the bundler leave out the
// modules a chunk does not use.
export { applyPage, type SealedChanges, sealChanges, writeSealed } from './apply.js';
export {
  dropCart,
  type HeldCartItem,
  heldCarts,
  heldCount,
  holdCart,
  type PosCart,
  type PosCartCustomer,
  type PosCartExchange,
  type PosCartLine,
  resumeCart,
  saveScreenCart,
  SCREEN_CART,
  screenCart,
} from './carts.js';
export { LocalCopy, Mirror } from './copy.js';
export { type Box, isPin, PIN_ITERATIONS, PIN_LENGTH } from './crypto.js';
export { keepDashboard, keptDashboard } from './dashboard.js';
export {
  type CartRow,
  type DashboardRow,
  databaseName,
  deleteLocalDatabase,
  type DeviceShift,
  type HeldCart,
  type KeptDashboard,
  type KeptPlan,
  type MirroredTable,
  type NoticeRow,
  type OutboxBody,
  type OutboxEntry,
  type OutboxRow,
  type OutboxStatus,
  type PlanRow,
  type PosSaleRow,
  type PriceListItemRow,
  type ProductRow,
  type PullState,
  type RegisterClaim,
  type SealedRow,
  type ShiftRow,
  type ShiftTally,
  type StockRow,
  type StoredShift,
  SyncDatabase,
  type SyncNoticeRecord,
  type SyncTableName,
  TABLE_OF,
  type TableMark,
} from './database.js';
export {
  type DeviceIdentity,
  deviceNameParts,
  deviceStorageKey,
  forgetDevice,
  type IdentityStorage,
  newDeviceId,
  readDevice,
  saveDevice,
} from './device.js';
export { type LockRunner, SyncEngine, type SyncEngineOptions, type SyncStatus } from './engine.js';
export {
  type KeyProblem,
  type KeyRecord,
  type KeyResult,
  type KeyStatus,
  forgetPin,
  keyStatus,
  markPinAsked,
  MAX_WRONG_PINS,
  openKey,
  type PinWrap,
  renewServerKey,
  setPin,
  type Unlock,
} from './keys.js';
export { type Watch, watch } from './live.js';
export {
  addressChangesOf,
  type CustomerSave,
  customerChangesOf,
  dependentsOf,
  discardEntry,
  dismissNotice,
  isCounterCommand,
  isOpen,
  type OrderSave,
  retryEntry,
  saveCustomer,
  saveOrderDraft,
  type SaveResult,
} from './outbox.js';
export { changedCustomer, createdCustomer, projectCustomer } from './overlay.js';
export {
  dropClaim,
  floorsOf,
  keepClaim,
  localRegisters,
  type PosSaleSave,
  type PosSaveResult,
  productByBarcode,
  readClaim,
  savePosSale,
  stockOf,
  waitingAtCounter,
} from './pos.js';
export { keepPlan, keptPlan, planNow } from './plan.js';
export { lookUpPrices, productsOfVariants } from './prices.js';
export {
  dropOldSales,
  keptSalesFrom,
  loadRegisterSales,
  localSale,
  localSaleOf,
  newReturnId,
  type PosReturnResult,
  type PosReturnSave,
  type RegisterSalesPage,
  returnEffectOf,
  savePosReturn,
  withReturns,
  withWaitingReturns,
} from './returns.js';
export { STORAGE_FAILED } from './problems.js';
export {
  applyAnswers,
  NO_PUSH,
  pickBatch,
  type PushOutcome,
  releaseBatch,
  resetSending,
  takeBatch,
} from './push.js';
export {
  allRows,
  customerCommands,
  customerPage,
  customerSummaryOf,
  findCustomers,
  findProducts,
  localCustomer,
  type LocalCustomerFilter,
  type LocalCustomerPage,
  type LocalCustomerSort,
  type LocalPage,
  type LocalProductFilter,
  type LocalProductSort,
  outboxCounts,
  outboxEntries,
  outboxOf,
  PICKER_LIMIT,
  productPage,
  productSummaryOf,
  syncNotices,
} from './queries.js';
export {
  type CustomerRecord,
  customerRecord,
  type ProductRecord,
  productIndex,
  productRecord,
  searchText,
} from './records.js';
export {
  type CashMoveResult,
  type CashMoveSave,
  closeShift,
  EMPTY_TALLY,
  localCashReasons,
  moveCash,
  openShift,
  readShift,
  type ReturnEffect,
  type SaleEffect,
  type ShiftCloseResult,
  type ShiftCloseSave,
  type ShiftOpenResult,
  type ShiftOpenSave,
  shiftAfterReturn,
  shiftAfterSale,
  shiftReportOf,
  type ShiftReportFields,
  type ShiftStart,
  shiftStart,
  type ShiftState,
  shiftState,
} from './shift.js';
export { NO_PULL, readPullState, syncedAtOf } from './state.js';
