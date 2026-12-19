import type { RealtimeEvent } from '@rassemble/shared'
import { useEffect } from 'react'
import { io } from 'socket.io-client'
import { useAppStore } from '../store/useAppStore'
import { useAuthStore } from '../store/useAuthStore'
import { setSocketId } from './api'

const INVALIDATE: RealtimeEvent = 'invalidate'

/**
 * Keeps the data fresh: when someone else changes something, the API sends
 * "invalidate" and we reload (debounced, so a burst of changes costs one request).
 */
export function useRealtime(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const socket = io({
      path: '/socket.io',
      // Re-read on every (re)connection, so a refreshed token is used.
      auth: (cb) => cb({ token: useAuthStore.getState().session?.accessToken }),
    })
    let timer: ReturnType<typeof setTimeout> | undefined

    socket.on('connect', () => setSocketId(socket.id))
    socket.on('disconnect', () => setSocketId(undefined))
    socket.on(INVALIDATE, () => {
      clearTimeout(timer)
      timer = setTimeout(() => void useAppStore.getState().load(), 300)
    })

    return () => {
      clearTimeout(timer)
      setSocketId(undefined)
      socket.disconnect()
    }
  }, [enabled])
}
