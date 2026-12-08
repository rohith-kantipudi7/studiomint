import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const PUBLIC_URL = 'http://127.0.0.1:5173';
const SCENES = ['home', 'work', 'studio', 'contact'];
const QUOTES = [
  'The big picture. The smallest details.',
  "Don't just imagine. Step inside.",
  'A small shift. An entirely new mood.',
  'Every possibility needs a starting point.',
  'Good things come together, naturally.',
  'Make yourself at home.',
];

const scene = (page, id) => page.locator(`.ps-panel[data-panel="${id}"]`);
const navigation = (page, id) => page.locator(`.ps-nav button[data-scene="${id}"]`);

async function quoteText(locator) {
  return (await locator.innerText()).replace(/\s+/g, ' ').trim();
}

async function expectQuote(locator, text) {
  await expect.poll(() => quoteText(locator)).toBe(text);
}

async function expectScene(page, id) {
  await expect(scene(page, id)).toBeVisible();
  await expect(navigation(page, id)).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.ps-panel.is-active')).toHaveCount(1);
  for (const other of SCENES.filter(value => value !== id)) await expect(scene(page, other)).toBeHidden();
}

async function goToScene(page, id) {
  await navigation(page, id).click();
  await expectScene(page, id);
}

async function rendererReady(page) {
  await expect.poll(() => page.locator('.ps-shell').getAttribute('data-renderer'), { timeout: 60_000 }).toMatch(/^(ready|fallback)$/);
  return page.locator('.ps-shell').getAttribute('data-renderer');
}

test.describe('compact public Studio Mint site', () => {
  test.setTimeout(90_000);

  test('four public scenes preserve the quotes, discovery, comparison and local brief without exposing the editor', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(PUBLIC_URL);
    await expect(page.locator('.ps-panel')).toHaveCount(4);
    await expectScene(page, 'home');
    await expectQuote(page.locator('#home-title'), 'Thoughtfully designed. Uniquely yours.');
    await expect(page.locator('.faq-section, .studio-editor, .header-cta')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /(?:enter|open) design studio|import (?:a |your )?(?:model|design)/i })).toHaveCount(0);
    await expect(page.locator('a[href*="127.0.0.1:5174"]')).toHaveCount(1);
    const teamLink = page.locator('.ps-team-link');
    await expect(teamLink).toHaveAttribute('href', /^http:\/\/127\.0\.0\.1:5174\//);
    expect(await teamLink.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeLessThanOrEqual(12);

    const renderer = await rendererReady(page);
    if (renderer === 'ready') await expect(page.locator('[data-public-stage] canvas')).toBeVisible();

    await goToScene(page, 'work');
    await expectQuote(page.locator('#work-title'), 'Considered. Crafted. Lived in.');
    await expect(page.locator('.ps-project-card')).toHaveCount(2);
    await expect(page.locator('[data-project-pair]')).toContainText('The Mint Residence');
    await expect(page.locator('[data-project-pair]')).toContainText('The Courtyard House');
    if (renderer === 'ready') {
      await expect(page.locator('[data-transformation]')).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
      const comparison = page.getByRole('slider', { name: 'Compare the empty room and designed room' });
      await comparison.focus();
      await comparison.press('End');
      await expect.poll(() => page.locator('[data-transformation]').evaluate(element => element.style.getPropertyValue('--comparison').trim())).toBe('100%');
      await comparison.press('Home');
      await expect(comparison).toHaveValue('0');
    }

    await goToScene(page, 'studio');
    await expectQuote(page.locator('#studio-title'), 'We believe a space should feel as good as it looks.');
    await page.locator('button[data-service="1"]').click();
    await expect(page.locator('button[data-service="1"]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-service-detail]')).toContainText('A space that feels like you.');
    await page.locator('button[data-service="1"]').press('ArrowRight');
    await expect(page.locator('button[data-service="2"]')).toHaveAttribute('aria-selected', 'true');
    await expectScene(page, 'studio');

    await goToScene(page, 'contact');
    await expectQuote(page.locator('#contact-title'), "Have a space in mind? Let's give it some soul.");
    // Several requests in one event loop exercise the interrupted transition path.
    await page.locator('.ps-nav').evaluate(nav => {
      for (const id of ['work', 'studio', 'home']) nav.querySelector(`button[data-scene="${id}"]`).click();
    });
    await expectScene(page, 'home');
    await page.goBack();
    await expectScene(page, 'studio');
    await page.goForward();
    await expectScene(page, 'home');

    await goToScene(page, 'work');
    await page.locator('button[data-project-next]').click();
    await expect(page.locator('[data-project-pair]')).toContainText('A Still Space');
    await expect(page.locator('[data-project-pair]')).toContainText('Room to Gather');
    await page.locator('button[data-project="2"]').click();
    const project = page.locator('.ps-project-dialog');
    await expect(project).toBeVisible();
    await expect(project.getByRole('heading')).toHaveText('A Still Space');
    await expect(project).toContainText('Less clutter. More room to breathe.');
    await project.locator('button[data-discuss-project]').click();
    await expect(project).toBeHidden();
    await expectScene(page, 'contact');

    await page.getByLabel('Your name', { exact: true }).fill('Maya Kapoor');
    await page.getByLabel('Email address', { exact: true }).fill('maya@example.test');
    await page.getByLabel('Your vision', { exact: true }).fill('A warm family home with an open kitchen.');
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Prepare my project brief' }).click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe('studio-mint-project-brief.txt');
    const brief = await readFile(await download.path(), 'utf8');
    expect(brief).toContain('Maya Kapoor');
    expect(brief).toContain('maya@example.test');
    expect(brief).toContain('A warm family home with an open kitchen.');
    expect(brief).toContain('Thoughtful spaces. A fresh perspective.');
    expect(brief).toContain('Nothing has been sent.');
  });

  test('one wheel gesture changes the scene with an animated arrival while the document stays still', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(PUBLIC_URL);
    await expectScene(page, 'home');
    await page.evaluate(() => {
      window.publicPanelAnimations = [];
      document.querySelector('.ps-main').addEventListener('animationstart', event => {
        if (event.target.matches('.ps-panel')) window.publicPanelAnimations.push(event.animationName);
      });
    });
    const initialY = await page.evaluate(() => scrollY);
    await page.mouse.move(1320, 255);
    await page.mouse.wheel(0, 120);
    await expectScene(page, 'work');
    await expect.poll(() => page.evaluate(() => window.publicPanelAnimations)).toContain('ps-panel-enter');
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(initialY);
    await expect(page.locator('.ps-shell')).toHaveAttribute('data-scene', 'work');

    await page.locator('#work-title').focus();
    await page.keyboard.press('PageDown');
    await expectScene(page, 'studio');
    await page.locator('#studio-title').focus();
    await page.keyboard.press('PageUp');
    await expectScene(page, 'work');
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1)).toBe(true);
    expect(await page.evaluate(() => scrollY)).toBe(initialY);
  });

  test('mobile reduced motion keeps direct scene tabs, original thoughts and form input usable inside the viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(PUBLIC_URL);
    await expect(page.locator('.ps-shell')).toHaveAttribute('data-motion', 'reduced');
    for (const id of SCENES) await expect(navigation(page, id)).toBeVisible();
    await expectQuote(page.locator('#home-title'), 'Thoughtfully designed. Uniquely yours.');
    await goToScene(page, 'studio');
    for (let index = 0; index < QUOTES.length; index++) {
      await expectQuote(page.locator('[data-studio-quote]'), QUOTES[index]);
      await page.locator('button[data-next-quote]').click();
    }
    await expectQuote(page.locator('[data-studio-quote]'), QUOTES[0]);
    expect(await scene(page, 'studio').evaluate(element => getComputedStyle(element).overflowY)).toBe('auto');
    await scene(page, 'studio').evaluate(element => { element.scrollTop = element.scrollHeight; });
    expect(await page.evaluate(() => scrollY)).toBe(0);

    await goToScene(page, 'contact');
    const vision = page.getByLabel('Your vision', { exact: true });
    await vision.fill('A calm home, with room for everyday living.');
    await vision.press('ArrowRight');
    await vision.press('PageDown');
    await expectScene(page, 'contact');
    await expect(vision).toHaveValue('A calm home, with room for everyday living.');
    for (const id of SCENES) await expect(navigation(page, id)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1)).toBe(true);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test('public browsing never loads the internal editor and private source paths are denied', async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const requests = [];
    page.on('request', request => requests.push(request.url()));
    await page.goto(PUBLIC_URL);
    await rendererReady(page);
    for (const id of ['work', 'studio', 'contact']) await goToScene(page, id);
    const privateRequests = requests.filter(url => /\/src\/(?:editor\.js|scene\.js|cad\.js|internal\/)|\/apps\/workspace\/|\/api\/(?:projects|team|session)(?:[/?]|$)|pdfjs/i.test(url));
    expect(privateRequests).toEqual([]);
    for (const pathname of ['/src/editor.js', '/apps/workspace/index.html', '/src/internal/main.js']) {
      const response = await request.get(`${PUBLIC_URL}${pathname}`);
      expect(response.status(), pathname).toBe(404);
      expect(await response.text(), pathname).not.toContain('setupStudio');
    }
    await expect(page.locator('.studio-editor')).toHaveCount(0);
    await expect(page.locator('.ps-team-link')).toHaveCount(1);
  });
});
