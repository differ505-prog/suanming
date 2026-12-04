import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    reporters: 'verbose',
    coverage: {
      include: ['js/**/*.js'],
      exclude: ['js/app.js', 'js/liuyao-ui.js', 'js/animations.js', 'js/sound.js', 'js/ui.js']
    }
  }
});
