import type { RealtimeEvent } from '@rassemble/shared'
import { useEffect } from 'react'
import { io, type Socket } from 'socket.io-client'
import { useAppStore } from '../store/useAppStore'
import { useAuthStore } from '../store/useAuthStore'
import { setSocketId } from './api'
import { retryDelay } from './reconnect'

const INVALIDATE: RealtimeEvent = 'invalidate'

type SocketLike = Pick<Socket, 'on' | 'connect' | 'disconnect' | 'active' | 'id'>

/**
 * Reloads the data when someone else changes something, and after each reconnection, for what was
 * missed meanwhile. Debounced, so a burst of changes costs one request. Returns the function to stop.
 */
export function followChanges(socket: SocketLike, { reload, refresh }: { reload: () => void; refresh: () => Promise<string> }) {
  let reloadTimer: ReturnType<typeof setTimeout> | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let connectedBefore = false
  let refusals = 0
  let stopped = false

  const reloadSoon = () => {
    clearTimeout(reloadTimer)
    reloadTimer = setTimeout(reload, 300)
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
  socket.on('disconnect', () => setSocketId(undefined))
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
      reload: () => void useAppStore.getState().load(),
      refresh: () => useAuthStore.getState().refresh(),
    })
  }, [enabled])
}
