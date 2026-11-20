function isPreviewBuild(): boolean {
  // #ifdef H5
  if (import.meta.env.MODE === 'h5-local')
    return true
  // #endif
  return false
}

export const isLocalH5Preview = isPreviewBuild()
