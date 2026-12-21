import { create } from 'zustand'

interface ConnectionState {
  /** The API stopped answering. The session is kept and the data reloads by itself (lib/reconnect.ts). */
  interrupted: boolean
  setInterrupted: (interrupted: boolean) => void
}

/** Apart from the session, which is saved in localStorage on every change. */
export const useConnectionStore = create<ConnectionState>()((set) => ({
  interrupted: false,
  setInterrupted: (interrupted) => set({ interrupted }),
}))
