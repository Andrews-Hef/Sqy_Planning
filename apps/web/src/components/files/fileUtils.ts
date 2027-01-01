const MB = 1024 * 1024
/** Same as MAX_FILE_MB in the API. */
const MAX_FILE_MB = 15
export const ACCEPT = '.pdf,.mp3,.m4a,application/pdf,audio/mpeg,audio/mp4,audio/x-m4a'
export const RULES = `PDF, MP3 ou M4A, ${MAX_FILE_MB} Mo au plus.`

export const sizeText = (bytes: number) => (bytes < MB / 10 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / MB).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`)

/** Said at once, rather than after a long sending. The API checks it again. */
export const fileError = ({ name, size }: Pick<File, 'name' | 'size'>) => {
  if (!/\.(pdf|mp3|m4a)$/i.test(name)) return 'Seuls les fichiers PDF, MP3 et M4A sont acceptés.'
  if (!size) return 'Ce fichier est vide.'
  if (size > MAX_FILE_MB * MB) return `Ce fichier pèse ${sizeText(size)} : ${MAX_FILE_MB} Mo au plus.`
  return ''
}
