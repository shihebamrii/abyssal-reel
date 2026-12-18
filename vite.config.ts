import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import playgamaBridge from '@playgama/bridge/vite';

function platformSdkHtmlPlugin(mode: string): Plugin {
  return {
    name: 'platform-sdk-html',
    transformIndexHtml(html) {
      if (mode === 'playgama') {
        return html.replace('<!-- PLATFORM_SDK_SCRIPT -->', '');
      }
      if (mode === 'crazygames') {
        return html.replace(
          '<!-- PLATFORM_SDK_SCRIPT -->',
          '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>',
        );
      }
      if (mode === 'poki') {
        return html.replace(
          '<!-- PLATFORM_SDK_SCRIPT -->',
          '<script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>',
        );
      }
      // Default & production YouTube Playables build: strictly YouTube Game API v1 first
      return html.replace(
        '<!-- PLATFORM_SDK_SCRIPT -->',
        '<script src="https://www.youtube.com/game_api/v1"></script>',
      );
    },
    generateBundle() {
      if (mode === 'playgama') {
        const cfgPath = path.resolve(process.cwd(), 'playgama-bridge-config.json');
        if (fs.existsSync(cfgPath)) {
          this.emitFile({
            type: 'asset',
            fileName: 'playgama-bridge-config.json',
            source: fs.readFileSync(cfgPath, 'utf8'),
          });
        }
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const buildTarget =
    mode === 'playgama'
      ? 'playgama'
      : mode === 'crazygames'
        ? 'crazygames'
        : mode === 'poki'
          ? 'poki'
          : mode === 'production'
            ? 'youtube'
            : 'multi';

  const plugins: Plugin[] = [platformSdkHtmlPlugin(mode)];
  if (mode === 'playgama') {
    plugins.unshift(playgamaBridge() as unknown as Plugin);
  }

  return {
    base: './',
    define: {
      __BUILD_TARGET__: JSON.stringify(buildTarget),
    },
    plugins,
    build: {
      target: 'es2022',
      outDir: 'dist',
      assetsDir: 'assets',
      sourcemap: false,
      minify: 'esbuild',
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks: undefined,
        },
      },
    },
  };
});
