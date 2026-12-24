import type { Arrangement, FullSong, Song, SongImportInput, SongImportResult, SongInput } from '@rassemble/shared'
import { api } from '../lib/api'
import type { Changes } from '../lib/changes'
import { withArrangements } from '../modules/services/songArrangements'
import { nullify, put, type Slice } from './slice'

export interface SongsActions {
  // Services: songs (admin)
  /** Songs and arrangements are saved before the form closes: it shows the server's refusal and keeps the text. */
  addSong: (input: SongInput, id: string) => Promise<void>
  updateSong: (id: string, patch: Changes<SongInput>) => Promise<void>
  removeSong: (id: string) => void
  /** Not optimistic: all or nothing on the server, then everything is reloaded. */
  importSongs: (songs: SongImportInput[]) => Promise<SongImportResult>
  /** Returns its id. */
  addArrangement: (songId: string, input: Omit<Arrangement, 'id'>, id: string) => Promise<string>
  updateArrangement: (songId: string, id: string, patch: Changes<Omit<Arrangement, 'id'>>) => Promise<void>
  setDefaultArrangement: (songId: string, id: string) => void
  removeArrangement: (songId: string, id: string) => void
}

export const songsActions: Slice<SongsActions> = ({ set, get, sync }) => {
  const patchArrangements = (songId: string, fn: (arrangements: Arrangement[]) => Arrangement[]) =>
    set((s) => ({ songs: s.songs.map((x) => (x.id === songId ? withArrangements(x, fn(x.arrangements)) : x)) }))
  /** The song goes to its list, its lyrics to theirs. */
  const received = ({ sections, ...song }: FullSong, place: (songs: Song[], song: Song) => Song[]) =>
    set((s) => ({ songs: place(s.songs, song), songLyrics: put(s.songLyrics, { id: song.id, sections }) }))
  const replaceSong = (full: FullSong) => received(full, (songs, song) => songs.map((x) => (x.id === song.id ? song : x)))
  /** Added or changed, in the order of titles. */
  const putSong = (full: FullSong) => received(full, (songs, song) => put(songs, song).sort((a, b) => a.title.localeCompare(b.title, 'fr')))

  return {
    // ── Songs ──
    addSong: async (input, id) => {
      putSong(await api.songs.create({ ...input, id }))
    },
    updateSong: async (id, patch) => {
      putSong(await api.songs.update(id, patch))
    },
    removeSong: (id) => {
      set((s) => ({
        songs: s.songs.filter((x) => x.id !== id),
        plans: s.plans.map((p) => ({ ...p, items: p.items.map((it) => (it.songId === id ? { ...it, songId: undefined, arrangementId: undefined } : it)) })),
      }))
      sync(api.songs.remove(id))
    },
    importSongs: async (songs) => {
      try {
        return await api.songs.import(songs)
      } finally {
        // Also after a refusal: another admin may have just added the same song.
        await get().load()
      }
    },
    addArrangement: async (songId, input, id) => {
      replaceSong(await api.arrangements.create(songId, { ...input, id }))
      return id
    },
    updateArrangement: async (songId, id, patch) => {
      replaceSong(await api.arrangements.update(songId, id, nullify(patch)))
    },
    setDefaultArrangement: (songId, id) => {
      patchArrangements(songId, (list) => [...list].sort((a, b) => Number(b.id === id) - Number(a.id === id)))
      sync(api.arrangements.update(songId, id, { isDefault: true }), replaceSong)
    },
    removeArrangement: (songId, id) => {
      patchArrangements(songId, (list) => list.filter((a) => a.id !== id))
      // The server also writes the key in the plans that used it.
      sync(api.arrangements.remove(songId, id), () => void get().load())
    },
  }
}
