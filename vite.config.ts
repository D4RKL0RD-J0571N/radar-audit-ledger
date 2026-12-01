import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {viteSingleFile} from 'vite-plugin-singlefile';

export default defineConfig(() => {
  const isSingleFile = process.env.SINGLEFILE === 'true';
  const rootDir = import.meta.dirname;

  return {
    base: isSingleFile ? './' : '/',
    publicDir: isSingleFile ? (false as const) : 'public',
    define: {
      __RADAR_PORTABLE__: JSON.stringify(isSingleFile),
    },
    plugins: [
      react(),
      tailwindcss(),
      ...(isSingleFile
        ? [
            {
              name: 'escape-html-tags-in-singlefile-js',
              generateBundle(_options: unknown, bundle: Record<string, { type: string; code?: string }>): void {
                for (const item of Object.values(bundle)) {
                  if (item.type === 'chunk' && typeof item.code === 'string') {
                    // Escape HTML document/script tags inside JS strings/templates so no
                    // HTML parser or reverse proxy can ever mistake them for document tags.
                    item.code = item.code.replace(
                      /<(\/?(?:script|head|body|html)\b)/gi,
                      '\\x3c$1'
                    );
                  }
                }
              },
            },
            {
              name: 'strip-external-links-for-offline-portable',
              transformIndexHtml(html: string): string {
                return html
                  .replace(/<link[^>]*fonts\.googleapis\.com[^>]*>\s*/gi, '')
                  .replace(/<link[^>]*fonts\.gstatic\.com[^>]*>\s*/gi, '');
              },
            },
            viteSingleFile(),
            {
              name: 'clean-inline-crossorigin-attr',
              enforce: 'post' as const,
              transformIndexHtml(html: string): string {
                return html
                  .replace(/<script type="module" crossorigin>/g, '<script type="module">')
                  .replace(/<style rel="stylesheet" crossorigin>/g, '<style>');
              },
            },
          ]
        : []),
      // Copies src/assets into dist/ so root-relative URLs still resolve
      // in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error || isSingleFile) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    build: {
      target: 'es2022',
      assetsInlineLimit: isSingleFile ? 100000000 : 4096,
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
