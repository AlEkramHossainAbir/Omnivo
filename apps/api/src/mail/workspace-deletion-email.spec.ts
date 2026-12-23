import { describe, expect, it } from 'vitest';

import {
  type WorkspaceDeletionEmailInput,
  workspaceDeletionEmail,
} from './workspace-deletion-email.js';

const input: WorkspaceDeletionEmailInput = {
  to: 'ekram@nirvorshop.com',
  language: 'en',
  name: 'Al Ekram Hossain',
  workspace: 'nirvorshop',
  deletesOn: '30 Nov 2026',
  lastUsedOn: '28 Aug 2026',
  signInUrl: 'http://localhost:5173/login?workspace=nirvorshop',
};

describe('workspaceDeletionEmail', () => {
  it('says when, why and how to keep it, in English', () => {
    const mail = workspaceDeletionEmail(input);
    expect(mail.to).toEqual(['ekram@nirvorshop.com']);
    expect(mail.subject).toBe('nirvorshop will be deleted on 30 Nov 2026');
    expect(mail.text).toContain('ACTION REQUIRED');
    expect(mail.text).toContain('Your workspace will be deleted on 30 Nov 2026');
    expect(mail.text).toContain('nobody has used nirvorshop since 28 Aug 2026');
    expect(mail.text).toContain('Signing in once is enough.');
    expect(mail.text).toContain(
      'Keep my workspace: http://localhost:5173/login?workspace=nirvorshop',
    );
    expect(mail.text).toContain('You get this email because you are an owner of nirvorshop');
    expect(mail.html).toContain('href="http://localhost:5173/login?workspace=nirvorshop"');
  });

  it('is all Bangla for a Bangla owner', () => {
    const mail = workspaceDeletionEmail({
      ...input,
      language: 'bn',
      deletesOn: '৩০ নভে, ২০২৬',
      lastUsedOn: '২৮ আগ, ২০২৬',
    });
    expect(mail.subject).toBe('nirvorshop ৩০ নভে, ২০২৬ তারিখে মুছে ফেলা হবে');
    expect(mail.text).toContain('জরুরি');
    expect(mail.text).toContain('২৮ আগ, ২০২৬-এর পর থেকে nirvorshop কেউ ব্যবহার করেননি');
    expect(mail.text).toContain('Workspace রাখুন: ');
    expect(mail.text).not.toContain('Keep my workspace');
  });

  it('escapes what people typed in the HTML and keeps it as typed in the text', () => {
    const mail = workspaceDeletionEmail({ ...input, workspace: '<b>Rahman & Sons</b>' });
    expect(mail.html).toContain('&lt;b&gt;Rahman &amp; Sons&lt;/b&gt;');
    expect(mail.html).not.toContain('<b>Rahman');
    expect(mail.text).toContain('nobody has used <b>Rahman & Sons</b> since');
    expect(mail.subject).toBe('<b>Rahman & Sons</b> will be deleted on 30 Nov 2026');
  });
});
