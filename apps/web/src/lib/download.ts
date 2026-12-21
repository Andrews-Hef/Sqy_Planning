/** Save a blob as a file. */
export function downloadBlob(blob: Blob, filename: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}

/** Save CSV text as a file. fetch() drops the BOM: put it back so that Excel reads the accents. */
export function downloadCsv(text: string, filename: string) {
  downloadBlob(new Blob([text.startsWith('\uFEFF') ? text : '\uFEFF' + text], { type: 'text/csv;charset=utf-8' }), filename)
}
