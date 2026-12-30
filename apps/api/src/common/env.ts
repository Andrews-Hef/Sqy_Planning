/** Fail fast on missing or placeholder secrets. */
export function checkEnv() {
  const missing = ['DATABASE_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'].filter((k) => !process.env[k])
  if (missing.length) throw new Error(`Variables d'environnement manquantes : ${missing.join(', ')}`)
  if (process.env.NODE_ENV === 'production') {
    for (const k of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
      const v = process.env[k]!
      if (v.startsWith('change-me') || v.length < 32) throw new Error(`${k} doit être un secret aléatoire d'au moins 32 caractères en production`)
    }
    // A session would never end: each token would be accepted in place of the other.
    if (process.env.JWT_ACCESS_SECRET === process.env.JWT_REFRESH_SECRET) throw new Error('JWT_ACCESS_SECRET et JWT_REFRESH_SECRET doivent être deux secrets différents en production')
  }
}
