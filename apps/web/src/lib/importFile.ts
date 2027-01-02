const MAX_BYTES = 1024 * 1024

/** What a spreadsheet can save and an import can read. */
export const IMPORT_ACCEPT = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.csv,.txt,.tsv,text/csv,text/plain,text/tab-separated-values'

/** A file chosen for an import, as the API expects it: base64, unchanged. */
export async function readImportFile(file: File): Promise<{ data: string } | { error: string }> {
  if (file.size > MAX_BYTES) return { error: 'Le fichier dépasse 1 Mo. Découpez-le en plusieurs fichiers, en recopiant la ligne de titres en haut de chacun.' }
  const content = await file.arrayBuffer().catch(() => null)
  if (!content) return { error: 'Le fichier n’a pas pu être lu. Choisissez-le de nouveau.' }
  const bytes = new Uint8Array(content)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { data: btoa(binary) }
}
