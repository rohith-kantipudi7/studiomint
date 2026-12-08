import { test, expect } from '@playwright/test';

test.describe('live homepage experience', () => {
  test.setTimeout(120_000);

  async function openExperience(page) {
    await page.goto('/');
    const hero = page.locator('.hero-visual');
    await expect(hero).toHaveAttribute('data-home-mode', 'live');
    await expect(hero).toHaveAttribute('data-home-ready', 'true', { timeout: 60_000 });
    const canvas = hero.locator('.hx-stage canvas');
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveCount(1);
    return { hero, canvas };
  }

  async function setRange(input, value) {
    await input.evaluate((element, next) => {
      element.value = String(next);
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
  }

  test('real 3D, same-room comparisons, material and lighting controls retain the photo collection', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const { hero, canvas } = await openExperience(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Thoughtfully designed.*Uniquely yours/s);

    // Hold the camera still so this assertion measures the design comparison,
    // rather than a camera transition or automatic scroll movement.
    const motion = page.locator('button[data-home-motion]');
    if (await motion.getAttribute('aria-pressed') === 'true') await motion.click();
    await expect(motion).toHaveAttribute('aria-pressed', 'false');
    await page.locator('button[data-home-chapter="1"]').click();
    await expect(hero).toHaveAttribute('data-home-chapter', '1');

    const compareToggle = page.locator('button[data-home-compare-toggle]');
    await compareToggle.click();
    await expect(compareToggle).toHaveAttribute('aria-pressed', 'true');
    const compare = page.getByRole('slider', { name: 'Compare before and after in 3D', exact: true });
    await expect(compare).toBeVisible();
    await setRange(compare, 0);
    await expect(hero).toHaveAttribute('data-home-compare', '0');
    const afterDesign = (await canvas.screenshot()).toString('base64');
    await setRange(compare, 100);
    await expect(hero).toHaveAttribute('data-home-compare', '100');
    await expect.poll(async () => (await canvas.screenshot()).toString('base64')).not.toBe(afterDesign);
    await setRange(compare, 37);
    await expect(hero).toHaveAttribute('data-home-compare', '37');
    await compareToggle.click();
    await expect(compareToggle).toHaveAttribute('aria-pressed', 'false');
    await expect(hero).toHaveAttribute('data-home-compare', 'off');

    await page.locator('button[data-home-palette="sage"]').click();
    await expect(page.locator('button[data-home-palette="sage"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(hero).toHaveAttribute('data-home-palette', 'sage');
    await page.locator('button[data-home-environment]').click();
    await expect(hero).toHaveAttribute('data-home-environment', 'evening');
    await expect(page.locator('button[data-home-environment]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('button[data-home-chapter="2"]').click();
    await expect(hero).toHaveAttribute('data-home-chapter', '2');
    const explore = page.locator('button[data-home-explore]');
    await explore.click();
    await expect(explore).toHaveAttribute('aria-pressed', 'true');
    await explore.click();
    await expect(explore).toHaveAttribute('aria-pressed', 'false');

    await page.locator('button[data-hero-mode="photo"]').click();
    await expect(hero).toHaveAttribute('data-home-mode', 'photo');
    await page.getByRole('button', { name: 'Next featured space', exact: true }).click();
    await expect(page.locator('.hero-caption-label')).toHaveText('THE COURTYARD HOUSE');
    await page.getByRole('button', { name: 'Previous featured space', exact: true }).click();
    await expect(page.locator('.hero-caption-label')).toHaveText('THE MINT RESIDENCE');
    await page.locator('button[data-hero-mode="live"]').click();
    await expect(hero).toHaveAttribute('data-home-mode', 'live');
    await expect(canvas).toBeVisible();
    await expect(hero.locator('.hx-stage canvas')).toHaveCount(1);

    const transformation = page.locator('#transformation');
    await transformation.scrollIntoViewIfNeeded();
    const visual = transformation.locator('.tx-visual');
    await expect(visual).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
    const pair = await visual.evaluate(element => {
      const before = element.querySelector('img[data-tx-before]');
      const after = element.querySelector('img[data-tx-after]');
      return {
        before: before.src,
        after: after.src,
        beforeSize: [before.naturalWidth, before.naturalHeight],
        afterSize: [after.naturalWidth, after.naturalHeight],
      };
    });
    expect(pair.before).toMatch(/^data:image\/(?:png|jpeg|webp);base64,/);
    expect(pair.after).toMatch(/^data:image\/(?:png|jpeg|webp);base64,/);
    expect(pair.before).not.toBe(pair.after);
    expect(pair.beforeSize[0]).toBeGreaterThan(500);
    expect(pair.beforeSize).toEqual(pair.afterSize);
    const transformationSlider = page.getByRole('slider', { name: 'Compare the empty room and designed room', exact: true });
    await setRange(transformationSlider, 72);
    await expect.poll(() => visual.evaluate(element => element.style.getPropertyValue('--transformation').trim())).toBe('72%');
    await transformationSlider.focus();
    await transformationSlider.press('End');
    await expect(transformationSlider).toHaveValue('100');
    await transformationSlider.press('Home');
    await expect(transformationSlider).toHaveValue('0');
    expect(errors).toEqual([]);
  });

  test('mobile reduced motion keeps explicit controls, original copy and normal page navigation usable', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const { hero, canvas } = await openExperience(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Thoughtfully designed.*Uniquely yours/s);
    await expect(page.locator('button[data-home-motion]')).toHaveAttribute('aria-pressed', 'false');

    const chapter = page.locator('button[data-home-chapter="2"]');
    await chapter.click();
    await expect(hero).toHaveAttribute('data-home-chapter', '2');
    await page.locator('#projects').scrollIntoViewIfNeeded();
    await expect(page.locator('#projects')).toBeInViewport();
    await expect(hero).toHaveAttribute('data-home-chapter', '2');
    await hero.scrollIntoViewIfNeeded();
    await expect(canvas).toBeVisible();

    const compareToggle = page.locator('button[data-home-compare-toggle]');
    await compareToggle.click();
    const compare = page.getByRole('slider', { name: 'Compare before and after in 3D', exact: true });
    await expect(compare).toBeVisible();
    await compare.focus();
    await compare.press('End');
    await expect(hero).toHaveAttribute('data-home-compare', '100');
    await compare.press('Home');
    await expect(hero).toHaveAttribute('data-home-compare', '0');
    await compareToggle.click();
    await page.locator('button[data-home-palette="clay"]').click();
    await expect(hero).toHaveAttribute('data-home-palette', 'clay');
    await expect(page.locator('.header-cta')).toBeAttached();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });

  test('without WebGL the homepage keeps a working photographic fallback and its original content', async ({ page }) => {
    await page.addInitScript(() => {
      const nativeContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...options) {
        if (/^(?:webgl2?|experimental-webgl)$/i.test(String(type))) return null;
        return nativeContext.call(this, type, ...options);
      };
    });
    await page.goto('/');
    const hero = page.locator('.hero-visual');
    await expect(hero).toHaveAttribute('data-home-ready', 'error', { timeout: 60_000 });
    await expect(hero.locator('[data-home-fallback]')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Thoughtfully designed.*Uniquely yours/s);
    await expect(page.locator('.header-cta')).toBeAttached();

    await page.locator('button[data-home-use-photo]').click();
    await expect(hero).toHaveAttribute('data-home-mode', 'photo');
    await expect(hero.locator('[data-home-fallback]')).toBeHidden();
    await expect.poll(() => hero.locator('.hero-image').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Next featured space', exact: true }).click();
    await expect(page.locator('.hero-caption-label')).toHaveText('THE COURTYARD HOUSE');
    await page.getByRole('button', { name: 'Previous featured space', exact: true }).click();
    await expect(page.locator('.hero-caption-label')).toHaveText('THE MINT RESIDENCE');
    await expect(page.locator('.hero-studio-card')).toBeVisible();
  });
});
