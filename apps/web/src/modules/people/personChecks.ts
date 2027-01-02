/** Same rules and messages as the API (people/checks.ts). `saved`: an old value left as it is does not block the other fields. */
export const birthdateError = (day: string, today: string, saved = '') => (day && day !== saved && day > today ? 'La date de naissance est dans le futur.' : undefined)

export const phoneError = (phone: string, saved = '') => (phone.trim() && phone.trim() !== saved.trim() && !/\d/.test(phone) ? 'Ce numéro de téléphone ne contient aucun chiffre.' : undefined)
