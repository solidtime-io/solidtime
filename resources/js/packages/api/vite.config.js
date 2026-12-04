import { resolve } from 'path';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';

export default defineConfig({
    plugins: [dts({ exclude: ['src/**/*.test.ts'] })],
    build: {
        lib: {
            // Could also be a dictionary or array of multiple entry points
            entry: resolve(__dirname, 'src/index.ts'),
            name: 'SolidtimeApi',
            // the proper extensions will be added
            fileName: 'solidtime-api',
        },
    },
});
