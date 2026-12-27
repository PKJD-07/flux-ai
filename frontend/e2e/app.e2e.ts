// Each test signs in as a new, empty user (backend/tests/e2e_server.py).
import { expect, test, type Page } from '@playwright/test';

const ORIGIN = { Origin: 'http://localhost:4173' };
const WAKING = 'Waking up the server…';

const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

test.beforeEach(async ({ page }) => {
  expect((await page.request.get('/api/v1/test/sign-in')).ok()).toBe(true);
});

// Records an expense without the screen, for tests about something else
async function addExpense(page: Page, amount: string) {
  const categories = await (await page.request.get('/api/v1/categories')).json();
  const food = categories.find((c: { name: string }) => c.name === 'Food');
  const res = await page.request.post('/api/v1/transactions', {
    headers: ORIGIN,
    data: { amount, type: 'expense', category_id: food.id, description: 'Groceries', date: todayIST() },
  });
  expect(res.status()).toBe(201);
}

test('add a transaction', async ({ page }) => {
  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Add your first transaction' }).click();

  const form = page.getByRole('dialog');
  await form.getByLabel('Amount (₹)').fill('250');
  await form.getByLabel('Category').selectOption({ label: 'Food' });
  await form.getByLabel('Description').fill('Lunch with friends');
  await form.getByRole('button', { name: 'Create transaction' }).click();

  await expect(form).toBeHidden();
  await expect(page.getByText('Lunch with friends').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText(/1 transaction ·/)).toBeVisible();
});

test('set a budget', async ({ page }) => {
  await addExpense(page, '250');
  await page.goto('/budgets');
  await page.getByRole('button', { name: 'Add budget' }).click();

  const form = page.getByRole('dialog');
  await form.getByLabel('Category').selectOption({ label: 'Food' });
  await form.getByLabel('Monthly limit (₹)').fill('1000');
  await form.getByRole('button', { name: 'Create budget' }).click();

  await expect(form).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Food' })).toBeVisible();
  await expect(page.getByText(/^25(\.0+)?% used$/)).toBeVisible();
});

test('reach a goal', async ({ page }) => {
  await page.goto('/goals');
  await page.getByRole('button', { name: 'Add your first goal' }).click();

  const form = page.getByRole('dialog');
  await form.getByLabel('Name').fill('New laptop');
  await form.getByLabel('Target amount (₹)').fill('1000');
  await form.getByLabel('Target date').fill(`${Number(todayIST().slice(0, 4)) + 1}-12-31`);
  await form.getByRole('button', { name: 'Save goal' }).click();
  await expect(form).toBeHidden();

  await page.getByRole('button', { name: 'Add or withdraw money, New laptop' }).click();
  await form.getByLabel('Amount (₹)').fill('1000');
  await form.getByRole('button', { name: 'Add', exact: true }).click();

  await expect(form).toBeHidden();
  await expect(page.getByText('Reached', { exact: true })).toBeVisible();
  await expect(page.getByText(/Fully saved/)).toBeVisible();
});

test('ask a question, answered by the fake AI', async ({ page }) => {
  await addExpense(page, '250'); // with no records the app answers without the AI
  await page.goto('/ask-flux');

  await page.getByLabel('Your question').fill('What are my top spending categories?');
  await page.getByRole('button', { name: 'Send' }).click();

  const chat = page.getByRole('region', { name: 'Conversation' });
  await expect(chat.getByText('This is the pretend AI used by the browser tests.')).toBeVisible();
});

test('sign out', async ({ page }) => {
  await page.goto('/overview');
  await page.getByRole('button', { name: 'Sign out' }).click();

  await expect(page).toHaveURL(/\/signin$/);
  expect((await page.request.get('/api/v1/auth/me')).status()).toBe(401);
  await page.goto('/overview');
  await expect(page).toHaveURL(/\/signin$/);
});

test('a sleeping server shows a message, then carries on', async ({ page }) => {
  let checks = 0;
  await page.route('**/api/v1/health', (route) =>
    ++checks < 3 ? route.fulfill({ status: 503, body: 'starting' }) : route.continue(),
  );
  await page.goto('/goals');

  await expect(page.getByText(WAKING)).toBeVisible();
  await expect(page.getByText('No goals yet')).toBeVisible();
  await expect(page.getByText(WAKING)).toBeHidden();
});

test('a failed read is tried again, a failed save is not', async ({ page }) => {
  const sent = { GET: 0, POST: 0 };
  await page.route('**/api/v1/goals', (route) => {
    const method = route.request().method() as 'GET' | 'POST';
    sent[method] += 1;
    const fails = method === 'POST' || sent.GET === 1;
    return fails ? route.fulfill({ status: 502, body: 'Bad Gateway' }) : route.continue();
  });

  await page.goto('/goals');
  await page.getByRole('button', { name: 'Add your first goal' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Name').fill('Holiday');
  await form.getByLabel('Target amount (₹)').fill('5000');
  await form.getByLabel('Target date').fill(`${Number(todayIST().slice(0, 4)) + 1}-12-31`);
  await form.getByRole('button', { name: 'Save goal' }).click();

  await expect(form.getByRole('alert')).toContainText('could not confirm that this was saved');
  expect(sent).toEqual({ GET: 2, POST: 1 });
});
