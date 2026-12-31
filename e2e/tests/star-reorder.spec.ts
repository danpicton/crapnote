import { test, expect, type Page } from '@playwright/test';

async function login(page: Page) {
  await page.goto('/login');
  await page.getByRole('textbox', { name: /username/i }).fill('admin');
  await page.getByRole('textbox', { name: /password/i }).fill('admin123');
  await page.getByRole('button', { name: /log in/i }).click();
  await expect(page).toHaveURL('/');
}

/** Create notes straight through the API and star each one, first to last. */
async function seedStarred(page: Page, titles: string[]) {
  await page.evaluate(async (ts) => {
    for (const t of ts) {
      const res = await fetch('/api/notes', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: t, body: '' }),
      });
      const { id } = await res.json();
      await fetch(`/api/notes/${id}/star`, { method: 'PATCH', credentials: 'include' });
    }
  }, titles);
}

/** Titles from this spec, in list order. Other specs share the account. */
const starTitles = async (page: Page) =>
  (await page.locator('li.note-item .note-title').allInnerTexts()).filter((t) => t.startsWith('Star '));

const row = (page: Page, title: string) => page.locator('li.note-item').filter({ hasText: title });

async function openStarred(page: Page) {
  await page.getByRole('button', { name: 'Starred', exact: true }).click();
  await expect(row(page, 'Star Alpha').locator('.row-grip')).toHaveCount(1);
}

test.describe('Arranging the Starred list', () => {
  test('starred notes join the end, and dragging one persists its new position', async ({ page }) => {
    await login(page);
    await seedStarred(page, ['Star Alpha', 'Star Bravo', 'Star Charlie']);
    await page.reload();
    await page.waitForSelector('li.note-item');

    // The main list is by last edit, and has nothing to drag.
    await expect.poll(() => starTitles(page)).toEqual(['Star Charlie', 'Star Bravo', 'Star Alpha']);
    await expect(page.locator('.row-grip')).toHaveCount(0);

    await openStarred(page);
    await expect.poll(() => starTitles(page)).toEqual(['Star Alpha', 'Star Bravo', 'Star Charlie']);

    await row(page, 'Star Charlie').hover();
    const grip = (await row(page, 'Star Charlie').locator('.row-grip').boundingBox())!;
    const target = (await row(page, 'Star Alpha').boundingBox())!;
    const saved = page.waitForResponse(
      (r) => r.url().includes('/api/notes/starred/order') && r.request().method() === 'PUT',
    );
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + 40, target.y + 2, { steps: 12 });
    // A drop indicator tracks where the row would land.
    await expect(page.locator('.row-drop-before, .row-drop-after')).toHaveCount(1);
    await page.mouse.up();
    await saved;
    await expect.poll(() => starTitles(page)).toEqual(['Star Charlie', 'Star Alpha', 'Star Bravo']);

    // The order must survive a reload — it lives on the server, not in the tab.
    await page.reload();
    await page.waitForSelector('li.note-item');
    await openStarred(page);
    await expect.poll(() => starTitles(page)).toEqual(['Star Charlie', 'Star Alpha', 'Star Bravo']);
  });
});
