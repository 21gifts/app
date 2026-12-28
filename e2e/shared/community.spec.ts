// Read-only, so it also runs against the running systems (CONTRIBUTING.md, Live check).
//
// Posts and habits belong to members: a test counts them and compares or prints no name and no text of them. Both lists
// must hold something: on a system in use an empty one means that the posts or the habits do not arrive.
import { expect, test, topic } from '../fixtures/environment';

test(
  'a visitor without an account reads the living room',
  topic('Community', 'Living room', 'Posts are shown to visitors'),
  async ({ page }) => {
    await page.goto('/welcome');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Welcome', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Log in', exact: true })).toBeVisible();
    await expect(page.locator('main li')).not.toHaveCount(0);
    await page.waitForLoadState('networkidle');
  },
);

test(
  'a visitor opens a post and reads its replies',
  topic('Community', 'Living room', 'Post opens with its replies'),
  async ({ page }) => {
    await page.goto('/welcome');
    const posts = page.locator('main li[data-message-id]');
    await expect(posts).not.toHaveCount(0);
    // a post that counts reactions, when the list holds one; the place in the list names no post
    const counted = posts.filter({
      has: page.getByRole('button', { name: /^[1-9].* reactions?$/ }),
    });
    const hasCounted = (await counted.count()) > 0;
    const post = (hasCounted ? counted : posts).first();
    const reactions = post.getByRole('button', { name: /^\d.* reactions?$/ });
    const replies = post.locator('li[data-reply-id]');
    await expect(replies).toHaveCount(0);
    const answer = page.waitForResponse('**/public-messages/*/replies');
    await reactions.click();
    const { messages } = (await (await answer).json()) as {
      messages: {
        name?: string;
        text?: string;
        hasPhoto?: boolean;
        hasVideo?: boolean;
        sats?: number;
      }[];
    };
    await expect(reactions).toHaveAttribute('aria-expanded', 'true');
    for (const text of ['Loading reactions…', 'Could not load reactions. Please try again.'])
      await expect(post.getByText(text, { exact: true })).toHaveCount(0);
    if (hasCounted) expect(messages.length > 0, 'a counted reply arrives').toBe(true);
    // the page leaves out a reply without a name or without anything to show
    const shown = messages.filter(
      ({ name, text, hasPhoto, hasVideo, sats = 0 }) =>
        name && (text || hasPhoto || hasVideo || sats > 0),
    );
    if (shown.length > 0) await expect(replies).not.toHaveCount(0);
    else await expect(replies).toHaveCount(0);
    await reactions.click();
    await expect(reactions).toHaveAttribute('aria-expanded', 'false');
    await expect(replies).toHaveCount(0);
    await page.waitForLoadState('networkidle');
  },
);

test(
  'another view of the living room asks a visitor to log in',
  topic('Community', 'Living room', 'Other views ask for the login'),
  async ({ page }) => {
    await page.goto('/welcome');
    // the posts show that the page is ready for the choice
    await expect(page.locator('main li')).not.toHaveCount(0);
    await page.getByRole('combobox', { name: 'Forum view' }).click();
    await page.getByRole('option', { name: 'Most popular', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Log in with your device' })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/login');
    await page.waitForLoadState('networkidle');
  },
);

test(
  'a visitor without an account sees the habits',
  topic('Community', 'Habits', 'Habits are shown to visitors'),
  async ({ page }) => {
    await page.goto('/habit-tracker');
    // exact and by its level: a habit is a heading too, and a failed assertion must not find one of them
    await expect(
      page.getByRole('heading', { level: 1, name: 'Habit-Tracker', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('article')).not.toHaveCount(0);
    await page.waitForLoadState('networkidle');
  },
);
