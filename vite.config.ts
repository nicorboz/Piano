import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// GitHub Pages sert le site sous /Piano/. En local, la base reste /.
const base = process.env.GITHUB_PAGES ? '/Piano/' : '/';

export default defineConfig({
  base,
  plugins: [react(), tailwindcss()],
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
