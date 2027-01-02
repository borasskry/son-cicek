// vite injects BASE_URL ('/son-cicek/' in production, './' in test builds)
export function assetUrl(path) {
  if (/^(https?:|blob:|data:|\/)/.test(path)) return path;
  let base = './'; try { base = import.meta.env.BASE_URL || './'; } catch { /* plain module, no bundler */ }
  return base + path;
}
