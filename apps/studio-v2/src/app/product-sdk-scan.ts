// Read only by optimizeDeps.entries: prebundles the product's SDK at start, so a product's first sketch does not
// make Vite find a new dependency and reload the page.
import '@ethlete/components';
