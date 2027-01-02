import type { AccountRequestInput } from '@rassemble/shared'
import { phoneError } from '../modules/people/personChecks'
import { emailError } from '../modules/people/personEmail'
import { MIN_PASSWORD_LENGTH } from './password'

export type SignUpDraft = Omit<AccountRequestInput, 'id'> & { confirm: string }

export const EMPTY_SIGN_UP: SignUpDraft = { firstName: '', lastName: '', email: '', phone: '', message: '', password: '', confirm: '' }

/** What the API would refuse, said next to each field. */
export function signUpErrors(draft: SignUpDraft): Partial<Record<keyof SignUpDraft, string>> {
  const errors = {
    firstName: draft.firstName.trim() ? undefined : 'Le prénom est obligatoire.',
    lastName: draft.lastName.trim() ? undefined : 'Le nom est obligatoire.',
    email: draft.email.trim() ? emailError(draft.email) : 'L’e-mail est obligatoire.',
    phone: phoneError(draft.phone),
    password: draft.password.length < MIN_PASSWORD_LENGTH ? `Au moins ${MIN_PASSWORD_LENGTH} caractères.` : undefined,
    confirm: draft.password === draft.confirm ? undefined : 'Les deux mots de passe ne correspondent pas.',
  }
  return Object.fromEntries(Object.entries(errors).filter(([, error]) => error))
}
