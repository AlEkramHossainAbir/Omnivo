import { isErrorCode } from '@omnivo/contracts';
import { i18n } from '@omnivo/i18n';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

import { ApiRequestError } from './api';

// The words of a refusal, with its params: "Tries left: 3." (two_step_code_wrong), "Wait 15
// minutes" (staff_sign_in_too_many). The ERP app keeps only the code in a form's error and lets
// Field and FormAlert write it, so the words follow a change of language. The console has one
// language (decision 7), and some of its refusals carry params, which a code alone loses: so the
// words are written here, once. Field and FormAlert show a message that is not a code as it is
export function problemText(error: ApiRequestError): string {
  return i18n.t(`errors.${error.code}`, { ...error.problem.params });
}

// The server's error into react-hook-form: under its box when the problem names one (its code, as
// in the ERP app), else at the top of the form with its words ('root.server', which the next
// submit clears by itself)
export function applyApiError<TValues extends FieldValues>(
  error: unknown,
  // From schema.keyof().options: matches the server's string names to typed field names
  fieldNames: readonly Path<TValues>[],
  setError: UseFormSetError<TValues>,
): void {
  // Not an ApiRequestError = a bug in our own code (no connection is an ApiRequestError too)
  if (!(error instanceof ApiRequestError)) {
    setError('root.server', { message: 'unknown_error' });
    return;
  }
  let placed = false;
  for (const [field, codes] of Object.entries(error.problem.fieldErrors ?? {})) {
    // find: string → Path<TValues> without a cast; a name the form does not have is left out
    const name = fieldNames.find((candidate) => candidate === field);
    const first = codes[0];
    if (name && first !== undefined) {
      setError(name, { message: isErrorCode(first) ? first : 'invalid_value' });
      placed = true;
    }
  }
  if (!placed) setError('root.server', { message: problemText(error) });
}

// What a refused code means, for the three code boxes (the app's code, a recovery code, the
// setup's first code). 'ended': the 5th wrong code (triesLeft 0) or a challenge older than 5
// minutes (staff_challenge_ended); a new challenge needs the password again. 'wrong': a code that
// is not right, with the tries left in its words. null: any other refusal, for applyApiError
export type CodeRefusal = { kind: 'ended' } | { kind: 'wrong'; text: string } | null;

export function codeRefusal(error: unknown): CodeRefusal {
  if (!(error instanceof ApiRequestError)) return null;
  if (error.code === 'staff_challenge_ended') return { kind: 'ended' };
  if (error.code !== 'two_step_code_wrong' && error.code !== 'recovery_code_wrong') return null;
  return error.problem.params?.triesLeft === 0
    ? { kind: 'ended' }
    : { kind: 'wrong', text: problemText(error) };
}
