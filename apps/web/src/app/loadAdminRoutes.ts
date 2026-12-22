/** The file could not be downloaded, as opposed to an error in one of its pages. */
export class LoadError extends Error {}

/** The back office, in a file of its own that members never download. */
export const loadAdminRoutes = () =>
  import('./AdminRoutes').catch((cause: unknown) => {
    throw new LoadError('Administration non chargée', { cause })
  })
