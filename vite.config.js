import { defineConfig } from 'vite';

// Pre-render the interface and a full text version into index.html from src/content.js, so the
// page paints instantly and search engines / no-JS readers get everything.
function prerender() {
  return {
    name: 'prerender-content',
    async transformIndexHtml(html, ctx) {
      if (!html.includes('<!--APP-->')) return html;
      const load = ctx.server
        ? (p) => ctx.server.ssrLoadModule(p)
        : async (p) => import(new URL(p, import.meta.url).href + `?t=${Date.now()}`);
      const r = await load('./src/ui/render.js');
      return html.replace('<!--APP-->', r.renderApp()).replace('<!--STATIC-->', r.renderStatic());
    },
  };
}

// Start downloading the 3D city chunk (and three.js, which it imports) with the page instead of
// after main.js has run; the game chunk, only needed on Play, at low priority.
function preloadWorld() {
  return {
    name: 'preload-world',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const chunks = Object.values(ctx.bundle || {}).filter((c) => c.type === 'chunk');
        const byFile = new Map(chunks.map((c) => [c.fileName, c]));
        const world = chunks.find((c) => /\/src\/world\/world\.js$/.test(c.facadeModuleId || ''));
        const urgent = world ? [world.fileName, ...world.imports.filter((f) => !byFile.get(f)?.isEntry)] : [];
        const lazy = (ctx.chunk?.dynamicImports ?? []).filter((f) => !urgent.includes(f) && byFile.has(f));
        const tag = (f, low) => ({
          tag: 'link',
          attrs: { rel: 'modulepreload', href: '/' + f, crossorigin: true, ...(low ? { fetchpriority: 'low' } : {}) },
          injectTo: 'head',
        });
        return { html, tags: [...urgent.map((f) => tag(f, false)), ...lazy.map((f) => tag(f, true))] };
      },
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [prerender(), preloadWorld()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
    modulePreload: { polyfill: false },
  },
});
