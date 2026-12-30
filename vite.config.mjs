import { defineConfig } from 'vite';

export default defineConfig({
    build: {
        target: 'es2020',
        lib: {
            entry: 'src/index.mts',
            name: 'hashcash',
            formats: ['es', 'umd'],
            fileName: format => format === 'es' ? 'index.mjs' : 'main.js',
        },
    },
});
