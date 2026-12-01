import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
    build: {
        lib: {
            entry: resolve(__dirname, 'src/index.ts'),
            name: 'SolidtimeComposables',
            fileName: 'solidtime-composables',
        },
        rollupOptions: {
            // Peer dependencies are provided by the consuming app
            external: [
                'vue',
                '@tanstack/vue-query',
                '@vueuse/core',
                'axios',
                'dayjs',
                /^dayjs\/.*/,
            ],
            output: {
                globals: {
                    'vue': 'Vue',
                    '@tanstack/vue-query': 'VueQuery',
                    '@vueuse/core': 'VueUse',
                    'axios': 'axios',
                    'dayjs': 'dayjs',
                    'dayjs/plugin/utc': 'dayjs_plugin_utc',
                },
            },
        },
    },
    resolve: {
        alias: {
            '@': resolve('../../'),
        },
    },
});
