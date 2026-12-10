import { describe, expect, it } from 'vitest';

import { FakeHostnames } from './fake-hostnames.js';

// Step 29f (G8): the fake's names say how they go
describe('FakeHostnames', () => {
  it('makes a name active, finds it, and forgets it once removed', async () => {
    const fake = new FakeHostnames();
    const made = await fake.create('www.sunanshop.test');
    if (made.kind !== 'made') throw new Error('not made');
    expect(made.hostname.state).toEqual({ kind: 'active' });
    expect((await fake.find('www.sunanshop.test'))?.id).toBe(made.hostname.id);
    expect((await fake.get(made.hostname.id))?.hostname).toBe('www.sunanshop.test');
    await fake.remove(made.hostname.id);
    expect(await fake.get(made.hostname.id)).toBeNull();
    expect(await fake.find('www.sunanshop.test')).toBeNull();
  });

  it('refuses refused.…, keeps pending.… waiting, and refuses a second of one name', async () => {
    const fake = new FakeHostnames();
    expect((await fake.create('refused.sunanshop.test')).kind).toBe('refused');
    const pending = await fake.create('pending.sunanshop.test');
    expect(pending.kind === 'made' && pending.hostname.state.kind).toBe('pending');
    expect(await fake.create('pending.sunanshop.test')).toEqual({
      kind: 'refused',
      detail: 'Duplicate custom hostname found.',
    });
  });

  it('lets a test stop an active name (G6)', async () => {
    const fake = new FakeHostnames();
    const made = await fake.create('www.sunanshop.test');
    if (made.kind !== 'made') throw new Error('not made');
    fake.set('www.sunanshop.test', { kind: 'gone', detail: null });
    expect((await fake.get(made.hostname.id))?.state.kind).toBe('gone');
  });
});
