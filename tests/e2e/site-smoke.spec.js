const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

test('homepage exposes critical calls to action and assets', async ({ page }) => {
  await page.goto('./');

  await expect(page.getByRole('heading', { name: /Philadelphia's community/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /Join us on Meetup/i }).first()).toHaveAttribute(
    'href',
    'https://www.meetup.com/code-coffee-philly/'
  );
  await expect(page.getByRole('link', { name: /Donate/i }).first()).toHaveAttribute(
    'href',
    'https://givebutter.com/c_o_d_e'
  );
  await expect(page.locator('#next-hackathon')).toContainText(/TIME TO NEXT HACKATHON/i);
  const eventImage = page.locator('img[src*="/images/events/"]').first();
  await expect(eventImage).toBeVisible();
  await expect.poll(() => eventImage.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
});

test('mobile navigation opens, exposes links, and closes after navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');

  const mobileNav = page.locator('#mobile-nav');
  await expect(mobileNav).not.toHaveClass(/active/);

  await page.getByRole('button', { name: /toggle menu/i }).click();
  await expect(mobileNav).toHaveClass(/active/);
  await expect(mobileNav.getByRole('link', { name: 'Donate' })).toHaveAttribute(
    'href',
    'https://givebutter.com/c_o_d_e'
  );

  await mobileNav.getByRole('link', { name: 'Events' }).click();
  await expect(mobileNav).not.toHaveClass(/active/);
  await expect(page.locator('#events')).toBeVisible();
});

test('search page loads generated search index', async ({ page }) => {
  const indexResponsePromise = page.waitForResponse(response =>
    response.url().endsWith('/index.json')
  );

  await page.goto('./search/');

  await expect(page.getByRole('heading', { name: 'Search', exact: true })).toBeVisible();
  const response = await indexResponsePromise;
  expect(response.ok()).toBe(true);

  const searchIndex = await response.json();
  expect(searchIndex.some(item => item.type === 'blog')).toBe(true);
  const siteBasePath = new URL('../', page.url()).pathname;
  expect(searchIndex.every(item => item.url.startsWith(siteBasePath))).toBe(true);

  const blogItem = searchIndex.find(item => item.type === 'blog');
  expect(blogItem).toBeTruthy();

  await page.locator('#search-input').fill(blogItem.title);
  await expect(
    page.locator('.search-result').filter({ hasText: blogItem.title }).first()
  ).toBeVisible();
});

test('blog page uses image paths compatible with the configured base path', async ({ page }) => {
  await page.goto('./blog/');

  await expect(page.getByRole('heading', { name: /Media/i })).toBeVisible();
  const siteBasePath = new URL('../', page.url()).pathname;
  const expectedImagePrefix = siteBasePath === '/' ? '/' : siteBasePath;
  const coverImages = page.locator(
    `img[src^="${expectedImagePrefix}images/"], img[src^="${expectedImagePrefix}blog/"]`
  );
  await expect(coverImages.first()).toBeVisible();
  await expect.poll(() => coverImages.first().evaluate(img => img.naturalWidth)).toBeGreaterThan(0);

  const rootRelativeImageCount = await page.locator('img[src^="/images/"]').count();
  if (siteBasePath !== '/') {
    expect(rootRelativeImageCount).toBe(0);
  }
});

test('blog post images are served by the site, not their original host', async ({ page }) => {
  // Any post with a remote image will do, so editing one post can't fail every PR
  const blog = path.join(__dirname, '../../content/blog');
  const slug = fs.readdirSync(blog, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name)
    .find(name => /!\[[^\]]*\]\(https?:/.test(fs.readFileSync(path.join(blog, name, 'index.md'), 'utf8')));
  test.skip(!slug, 'No post has a remote image');
  await page.goto(`./blog/${slug}/`);

  const images = page.locator('.blog-content-body img');
  const sources = await images.evaluateAll(elements => elements.map(element => element.src));
  expect(sources.length).toBeGreaterThan(0);
  for (let index = 0; index < sources.length; index++) {
    expect(new URL(sources[index]).origin).toBe(new URL(page.url()).origin);
    await expect.poll(() => images.nth(index).evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  }
});
