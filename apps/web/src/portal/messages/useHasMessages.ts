import { useAppStore } from '../../store/useAppStore'

/** The number of unread messages only comes with the right to have some: neither for a minor, nor in « Voir comme ». */
export const useHasMessages = () => useAppStore((s) => s.privateUnread !== undefined)
