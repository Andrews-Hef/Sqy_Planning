import * as argon2 from 'argon2'
import { turns } from '../common/in-turn'

/**
 * Each password holds a thread of Node for as long as it takes, and there are only four, also needed to
 * open a connection to the database (its name is looked up there): when a whole hall signs in, everything
 * else would wait behind the passwords. Two at a time take no longer in total.
 */
const inTurn = turns(2)

export const hashPassword = (password: string) => inTurn(() => argon2.hash(password))
export const verifyPassword = (hash: string, password: string) => inTurn(() => argon2.verify(hash, password))
