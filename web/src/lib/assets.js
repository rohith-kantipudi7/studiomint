// Runtime public assets follow the same base as Vite's generated scripts and styles.
export function assetUrl(path) {
  return `${import.meta.env?.BASE_URL || '/'}${path.replace(/^\/+/, '')}`;
}
