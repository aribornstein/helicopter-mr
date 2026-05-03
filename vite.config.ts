import { defineConfig } from 'vite';
import { iwsdkDev } from '@iwsdk/vite-plugin-dev';

const enableIwsdk = process.env.IWSDK_DEV === '1';
const iwsdkAiMode = process.env.IWSDK_AI_MODE === 'collaborate' ? 'collaborate' : 'agent';

export default defineConfig({
  plugins: enableIwsdk
    ? [
        iwsdkDev({
          emulator: {
            device: 'metaQuest3',
          },
          ai: {
            tools: ['copilot'],
            mode: iwsdkAiMode,
            screenshotSize: { width: 900, height: 700 },
          },
          verbose: true,
        }),
      ]
    : [],
  server: {
    host: '127.0.0.1',
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
});
