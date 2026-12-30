const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Same rule and message as the API (common/email.ts). `saved`: an old address that is not one, left as it is, does not block the other fields. */
export function emailError(email: string, saved = ''): string | undefined {
  const typed = email.trim()
  return typed && typed !== saved.trim() && !EMAIL.test(typed) ? 'Adresse e-mail invalide (exemple : prenom.nom@exemple.fr).' : undefined
}
