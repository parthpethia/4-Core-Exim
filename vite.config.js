import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * Strip product prices from src/data/products.json before bundling for the browser,
 * while preserving the raw JSON file for server-side seed/export scripts.
 */
function redactFallbackPricesPlugin() {
  return {
    name: 'redact-fallback-product-prices',
    enforce: 'pre',
    transform(code, id) {
      if (id.replace(/\\/g, '/').endsWith('/src/data/products.json')) {
        const parsed = JSON.parse(code);
        const sanitized = parsed.map(({ price: _price, ...rest }) => ({
          ...rest,
          price: null,
        }));
        return {
          code: JSON.stringify(sanitized),
          map: null,
        };
      }
      return null;
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    redactFallbackPricesPlugin(),
    react(),
    tailwindcss(),
  ],
  server: {
    // Match Supabase Auth Site URL / Google redirect (localhost:3000)
    port: 3000,
    strictPort: true,
  },
})
