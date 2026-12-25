// Official company logo artwork for the tower facades (SVGs in ./logos, recoloured for dark glass
// where the brand has a reversed version: Shopify's white wordmark, Robinhood in Robin Neon).
// `aspect` is the artwork's width / height, used to size the flush-mounted logo on each face.
// The *Mark entries are the brands' own icons (cut from the same artwork, or Simple Icons for the
// Robinhood feather), used on faces too narrow for the full wordmark.
export const LOGOS = {
  stripe: { url: new URL('./logos/stripe.svg', import.meta.url).href, aspect: 2.403 },
  shopify: { url: new URL('./logos/shopify.svg', import.meta.url).href, aspect: 3.188 },
  robinhood: { url: new URL('./logos/robinhood.svg', import.meta.url).href, aspect: 4.872 },
  prime: { url: new URL('./logos/prime.svg', import.meta.url).href, aspect: 7.709 },
  primeMark: { url: new URL('./logos/prime-mark.svg', import.meta.url).href, aspect: 1.577 },
  robinhoodMark: { url: new URL('./logos/robinhood-mark.svg', import.meta.url).href, aspect: 0.833 },
  shopifyMark: { url: new URL('./logos/shopify-mark.svg', import.meta.url).href, aspect: 0.896 },
  // black artwork (as supplied): reads dark by day, its letters lit white at night (see signs.js)
  jenna: { url: new URL('./logos/jenna.svg', import.meta.url).href, aspect: 3.057, dark: true },
  sevino: { url: new URL('./logos/sevino.svg', import.meta.url).href, aspect: 0.675 },
};
