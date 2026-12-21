import { createContext, useContext, type CSSProperties } from 'react'

/** Current module's colour, for what is rendered outside the layout (see Modal). */
export const AccentContext = createContext<string | undefined>(undefined)

/** Sets --accent; without a colour, the default from index.css applies. */
export const accentStyle = (color: string | undefined) => (color ? ({ '--accent': color } as CSSProperties) : undefined)

export const useAccentStyle = () => accentStyle(useContext(AccentContext))
