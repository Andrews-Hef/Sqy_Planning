/** Adresse de la base des tests. Refuse toute base dont le nom ne dit pas qu'elle sert aux tests : la vraie ne doit jamais être visée. */
export function testDatabaseUrl() {
  const url = process.env.TEST_DATABASE_URL
  if (!url) throw new Error('TEST_DATABASE_URL est absente : sans base, ces tests ne vérifient rien.')
  if (!URL.canParse(url)) throw new Error('TEST_DATABASE_URL n’est pas une adresse valide.')
  const name = decodeURIComponent(new URL(url).pathname.slice(1))
  if (!/(^|[_-])(tests?|essais?)\d*([_-]|$)/i.test(name)) {
    throw new Error(`Base « ${name} » refusée : son nom doit contenir le mot « test » ou « essai », par exemple rassemble_test.`)
  }
  return url
}
