/** Path of the app's script in index.html: its name changes with every version. */
export function entryScript(html: string) {
  return /<script[^>]*\ssrc="(\/assets\/[^"]+\.js)"/.exec(html)?.[1]
}
