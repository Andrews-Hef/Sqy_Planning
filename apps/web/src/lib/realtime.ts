import type { RealtimeEvent } from '@rassemble/shared'
import { useEffect } from 'react'
import { io, type Socket } from 'socket.io-client'
import { useAppStore } from '../store/useAppStore'
import { useAuthStore } from '../store/useAuthStore'
import { useConnectionStore } from '../store/useConnectionStore'
import { setSocketId } from './api'
import { retryDelay } from './reconnect'

const INVALIDATE: RealtimeEvent = 'invalidate'

/** Between two reloads of a screen while changes keep coming. */
const RELOAD_GAP_MS = 3_000

/**
 * Wait before a reload: short after a lone change, longer when the last reload has just left. `random`
 * (0 to 1) spreads it over a second, so that every open client does not ask for its data at once.
 */
const reloadDelay = (sinceLastMs: number, random = Math.random()) => Math.max(300, RELOAD_GAP_MS - sinceLastMs) + random * 1_000

type SocketLike = Pick<Socket, 'on' | 'connect' | 'disconnect' | 'active' | 'id'>

/**
 * Reloads the data when someone else changes something, and after each reconnection, for what was
 * missed meanwhile. Changes that arrive while a reload is waiting join it, without delaying it. One reload at a time:
 * those that arrive during it are read by a single one after it. `reload` says whether it succeeded; if not,
 * it is tried again, further and further apart. Returns the function to stop.
 */
export function followChanges(socket: SocketLike, { reload, refresh }: { reload: () => Promise<boolean>; refresh: () => Promise<string> }) {
  let reloadTimer: ReturnType<typeof setTimeout> | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let lastReload = -Infinity
  let reloading = false
  let changedMeanwhile = false
  let failures = 0
  let connectedBefore = false
  let refusals = 0
  let stopped = false

  const reloadSoon = () => {
    if (reloading) changedMeanwhile = true
    else reloadTimer ??= setTimeout(reloadNow, reloadDelay(Date.now() - lastReload))
  }
  const reloadNow = async () => {
    reloadTimer = undefined
    lastReload = Date.now()
    changedMeanwhile = false
    reloading = true
    const done = await reload()
    reloading = false
    if (stopped) return
    if (!done) reloadTimer = setTimeout(reloadNow, retryDelay(failures++))
    else {
      failures = 0
      if (changedMeanwhile) reloadSoon()
    }
  }
  const renew = async () => {
    const outcome = await refresh()
    // Otherwise the session is over, or DataGate opens a new socket once the API answers again.
    if (outcome === 'refreshed' && !stopped) socket.connect()
  }

  socket.on('connect', () => {
    setSocketId(socket.id)
    if (connectedBefore || refusals > 0) reloadSoon()
    connectedBefore = true
    refusals = 0
  })
  socket.on('disconnect', (reason: string) => {
    setSocketId(undefined)
    // Cut by the API: the session that opened it is over (new password, new role, access removed). socket.io
    // does not try again by itself; the current session is accepted, or refused below.
    if (reason === 'io server disconnect' && !stopped) socket.connect()
  })
  socket.on('connect_error', () => {
    // Network down: socket.io tries again by itself, further and further apart.
    if (socket.active) return
    // Refused by the API, usually an expired token: renew it at once, then wait longer and longer.
    retryTimer = setTimeout(() => void renew(), refusals === 0 ? 0 : retryDelay(refusals - 1))
    refusals++
  })
  socket.on(INVALIDATE, reloadSoon)

  return () => {
    stopped = true
    clearTimeout(reloadTimer)
    clearTimeout(retryTimer)
    setSocketId(undefined)
    socket.disconnect()
  }
}

/** Keeps the data fresh while `enabled`. */
export function useRealtime(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const socket = io({
      path: '/socket.io',
      // Re-read on every (re)connection, so a refreshed token is used.
      auth: (cb) => cb({ token: useAuthStore.getState().session?.accessToken }),
    })
    return followChanges(socket, {
      reload: async () => {
        await useAppStore.getState().load()
        return !useConnectionStore.getState().busy
      },
      refresh: () => useAuthStore.getState().refresh(),
    })
  }, [enabled])
}
