// Step 35a: the forms on /account that may come back with something to fix, by their hidden `form`
// field. Here and not in server/account.ts, so the page's component can name them too: only pages
// reach src/server (boundaries.spec.ts)
export type AccountFormName = 'details' | 'address' | 'add-order';
