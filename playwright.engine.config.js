import { defineConfig } from '@playwright/test';
import release from './playwright.config.js';

export default defineConfig({
  ...release,
  testMatch: ['architecture.spec.js', 'cad.spec.js', 'engine.spec.js', 'projects.spec.js', 'precision.spec.js', 'studio.spec.js'],
  // Superseded public-page cases are covered by public-site.spec.js on the real new site.
  grepInvert: /architecture website supports|mobile navigation and workspace|project briefs include|homepage live materials/,
  use: { ...release.use, baseURL: 'http://127.0.0.1:5175' },
});
