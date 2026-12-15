import { defineConfig, type Plugin } from 'vite'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tsconfigPaths from "vite-tsconfig-paths";
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

// 版本号只有一个来源：package.json，构建时注入 __APP_VERSION__ 供帮助页等信息展示。
const appVersion = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
).version as string;

// 生产构建注入 CSP。项目本身不向外部发送数据，只额外允许远程字体样式/字体文件；
// 开发服务器不注入，避免和 Vite/React Refresh 的内联脚本冲突。
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ')

function injectCspPlugin() {
  return {
    name: 'inject-csp-meta',
    apply: 'build' as const,
    transformIndexHtml(html: string) {
      return html.replace(
        '<head>',
        `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />`,
      )
    },
  }
}

// 生产环境让主线程与 JSON Worker 共享同一份迁移、签表和备份校验代码。
// 开发环境沿用 Vite 的 ?worker&url；构建时 Rollup 生成带哈希的相对地址。
function sharedBackupWorker(): Plugin {
  const virtual = '\0backup-worker-url';
  return {
    name: 'shared-backup-worker',
    enforce: 'pre',
    apply: 'build',
    resolveId(source) {
      if (source === '../../workers/jsonImportWorker.ts?worker&url') return virtual;
    },
    load(id) {
      if (id !== virtual) return;
      const entry = fileURLToPath(new URL('./src/workers/jsonImportWorker.ts', import.meta.url));
      const ref = this.emitFile({ type: 'chunk', id: entry, name: 'jsonImportWorker' });
      return `export default import.meta.ROLLUP_FILE_URL_${ref};`;
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  // GitHub Pages 部署：仓库名为 <repo-name>，base 需设为 '/<repo-name>/'
  // 若部署到自定义域名或用户名.github.io 根路径，则改为 './'
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  build: {
    // 本项目发布到公共的 GitHub Pages，sourcemap 会把完整源码暴露给任何访问者，
    // 因此生产构建默认不生成；需要排查线上问题时用 VITE_SOURCEMAP=1 临时开启。
    sourcemap: process.env.VITE_SOURCEMAP === '1',
    minify: 'terser',
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // 拆分大型第三方依赖到独立 chunk，减小初始 bundle 体积。
        // Excel 导入和截图导出按功能维度拆分，避免在首屏加载时把大体积库混入主包。
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('xlsx')) {
              return 'xlsx-vendor';
            }
            if (id.includes('html2canvas')) {
              return 'html2canvas-vendor';
            }
            if (id.includes('react-router-dom') || id.includes('/react/') || id.includes('/react-dom/') || id.includes('zustand')) {
              return 'react-vendor';
            }
            if (id.includes('lucide-react') || id.includes('clsx') || id.includes('tailwind-merge')) {
              return 'ui-vendor';
            }
          }
        },
      },
    },
  },
  worker: {
    format: 'es',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/xlsx')) return 'xlsx-vendor';
        },
      },
    },
  },
  plugins: [
    react({
      babel: {
        // 只在开发服务器注入组件定位属性，生产包不携带源码路径。
        plugins: command === 'serve' ? ['react-dev-locator'] : [],
      },
    }),
    tsconfigPaths(),
    sharedBackupWorker(),
    injectCspPlugin(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      manifest: false,
      includeAssets: [
        'favicon.svg',
        'site.webmanifest',
        'icons/apple-touch-icon.png',
        'icons/icon-192.png',
        'icons/icon-512.png',
      ],
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: false,
        navigateFallback: 'index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
      },
    }),
  ],
}))
