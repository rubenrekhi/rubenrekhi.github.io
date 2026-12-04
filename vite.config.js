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

export default defineConfig({
  base: '/',
  plugins: [prerender()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
    modulePreload: { polyfill: false },
  },
});
