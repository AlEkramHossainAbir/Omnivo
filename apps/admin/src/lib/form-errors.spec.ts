import '@omnivo/i18n/admin';

import type { ErrorCode, Problem } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { ApiRequestError } from './api';
import { codeRefusal, problemText } from './form-errors';
import { landingFor } from './nav';

function refused(code: ErrorCode, params?: Problem['params']): ApiRequestError {
  return new ApiRequestError({
    title: 'Refused',
    status: 401,
    detail: code,
    code,
    ...(params && { params }),
  });
}

describe('problemText', () => {
  it('writes the params into the words', () => {
    expect(problemText(refused('two_step_code_wrong', { triesLeft: 3 }))).toBe(
      'This code is not right. Type the newest code the app shows. Tries left: 3.',
    );
    expect(problemText(refused('staff_sign_in_too_many', { minutes: 15 }))).toBe(
      'Too many tries. Wait 15 minutes, then sign in again.',
    );
  });
});

describe('codeRefusal', () => {
  it('keeps the person on the code step while tries are left', () => {
    expect(codeRefusal(refused('recovery_code_wrong', { triesLeft: 1 }))).toEqual({
      kind: 'wrong',
      text: 'This recovery code does not work. Each code works once. Tries left: 1.',
    });
  });

  it('ends the challenge at the 5th wrong code and after its 5 minutes', () => {
    expect(codeRefusal(refused('two_step_code_wrong', { triesLeft: 0 }))).toEqual({
      kind: 'ended',
    });
    expect(codeRefusal(refused('staff_challenge_ended'))).toEqual({ kind: 'ended' });
  });

  it('leaves every other refusal to applyApiError', () => {
    expect(codeRefusal(refused('staff_sign_in_too_many', { minutes: 15 }))).toBeNull();
    expect(codeRefusal(new Error('a bug'))).toBeNull();
  });
});

describe('landingFor', () => {
  it('opens the plans for a role that may read them, else Your account', () => {
    // Step 23b.6. Since 24d.5 the four roles land on Workspaces or Coupons, which come first in
    // the sidebar (nav.spec.ts); a permission list with only the plans still lands on the plans
    expect(landingFor(['platform.plans.read'])).toBe('/plans');
    // Your account needs no permission, so `/` has a page even for a role with none
    expect(landingFor([])).toBe('/account');
  });
});
