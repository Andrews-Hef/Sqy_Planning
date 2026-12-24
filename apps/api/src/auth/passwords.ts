import * as argon2 from 'argon2'

/**
 * Passwords worked out at the same time. Each one holds a thread of Node for as long as it takes, and there are only
 * four, also needed to open a connection to the database (its name is looked up there): when a whole hall
 * signs in, everything else would wait behind the passwords. Two at a time take no longer in total.
 */
const AT_ONCE = 2

let running = 0
const waiting: (() => void)[] = []

/** Runs `work` when its turn comes, in the order of arrival. */
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running < AT_ONCE) running++
  else await new Promise<void>((resolve) => waiting.push(resolve))
  try {
    return await work()
  } finally {
    // The place goes straight to the next one.
    const next = waiting.shift()
    if (next) next()
    else running--
  }
}

export const hashPassword = (password: string) => inTurn(() => argon2.hash(password))
export const verifyPassword = (hash: string, password: string) => inTurn(() => argon2.verify(hash, password))
