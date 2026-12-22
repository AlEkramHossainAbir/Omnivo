/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular imports break module boundaries and tree-shaking.',
      // Step 17c: a bill line points at a goods receipt line, and a goods receipt a bill made points
      // at its bill. The two tables reference each other, and Drizzle reads a table's foreign keys
      // only when it is asked for them, after both files have loaded. Only these two files.
      // Step 28c: the same for a parcel and its payout. The parcel keeps the payout that paid it
      // (payout_id), and each payout line points at its parcel. Only these two files too.
      from: {
        pathNot: [
          '^packages/db/src/schema/(bills|goods-receipts)\\.ts$',
          '^packages/db/src/schema/storefront-(shipping|payouts)\\.ts$',
        ],
      },
      to: { circular: true },
    },
    {
      name: 'packages-not-to-apps',
      severity: 'error',
      comment: 'Shared packages are used by apps, never the other way round.',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'browser-packages-not-to-server',
      severity: 'error',
      comment:
        'ui, i18n and sync ship to the browser. Importing db or auth would bundle server code and secrets handling into the app.',
      from: { path: '^packages/(ui|i18n|sync)/' },
      to: { path: ['^packages/(db|auth)/', 'node_modules/(better-auth|drizzle-orm|postgres)/'] },
    },
    {
      name: 'contracts-only-zod',
      severity: 'error',
      comment:
        'contracts is loaded by the API and the browser alike. It may use zod and nothing else, so neither side pulls in the other side of the stack.',
      from: { path: '^packages/contracts/src/', pathNot: '\\.spec\\.ts$' },
      to: { pathNot: ['^packages/contracts/src/', 'node_modules/zod/'] },
    },
    {
      name: 'mocks-only-in-dev',
      severity: 'error',
      comment:
        'MSW and the mock handlers are dev tools. App code (the ERP app and, since step 23b, the Admin console) may load them only through the dynamic import in main.tsx, which a production build removes.',
      from: {
        path: '^apps/(app|admin)/src/',
        pathNot: ['^apps/(app|admin)/src/mocks/', '\\.spec\\.ts$'],
      },
      to: {
        path: ['^apps/(app|admin)/src/mocks/', 'node_modules/msw/'],
        dependencyTypesNot: ['dynamic-import'],
      },
    },
    {
      name: 'queue-only-in-worker',
      severity: 'error',
      comment:
        'The API hands work to the worker by writing an outbox row with emit(), in the same transaction as the change. A job put on the queue straight from a request is lost when that transaction rolls back after it, or runs before the data it needs is committed.',
      from: {
        path: '^apps/api/src/',
        pathNot: [
          '^apps/api/src/worker/',
          '^apps/api/src/worker\\.ts$',
          '\\.spec\\.ts$',
          // Step 27a: the one exception. An SMS carries a phone code or a tracking link, so it never
          // goes into the outbox table; SmsQueue adds it only after the order's transaction has
          // committed, so the rollback this rule guards against cannot happen to it
          '^apps/api/src/sms/sms-queue\\.ts$',
          // Step 23c: the second. A release belongs to no workspace, so it has no outbox row to
          // write (outbox_events.tenant_id is NOT NULL); WebsitePurgeQueue adds its job only after
          // the release's transaction has committed
          '^apps/api/src/website/website-purge-queue\\.ts$',
          // Step 30: the third. A password belongs to a person, not a workspace, so its emails have
          // no outbox row either; AccountMailQueue adds a job only after the reset's row is saved
          '^apps/api/src/auth/account-mail-queue\\.ts$',
          // Step 35a: the fourth. A shopper's sign-in code is a secret, like an SMS's, so it never
          // goes into the outbox table; ShopperMailQueue adds it only after the code's row is saved
          '^apps/api/src/shopper-mail/shopper-mail-queue\\.ts$',
          // Step 31b: the fifth. A deleted workspace has no outbox left to write to (its rows are
          // gone with it); StoragePurgeQueue adds the file job only after the delete has committed
          '^apps/api/src/storage/storage-purge-queue\\.ts$',
        ],
      },
      to: { path: 'node_modules/bullmq/' },
    },
    {
      name: 'api-not-to-worker',
      severity: 'error',
      comment:
        'worker/ is the other process (relay, queues, job runner). Feature code provides handlers that worker/ imports; it never imports worker/ itself, so the HTTP process never starts queue workers by accident.',
      from: {
        path: '^apps/api/src/',
        pathNot: ['^apps/api/src/worker/', '^apps/api/src/worker\\.ts$', '^apps/api/src/testing/'],
      },
      to: { path: '^apps/api/src/worker/' },
    },
    // More module boundary rules inside apps/api (accounting must not import inventory internals,
    // etc.) get added as the modular monolith takes shape.
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Only our own build output. node_modules must stay in the graph (doNotFollow above already
    // stops the cruise there): excluding it — or any path with /dist/ in it, which is where most
    // packages keep their code — removed the packages themselves, so rules that point at a package
    // (contracts-only-zod, queue-only-in-worker) could never fire.
    exclude: { path: '^(apps|packages)/[^/]+/(dist|dist-worker|build|coverage)/' },
  },
};
