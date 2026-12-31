// The pace of a run over its API requests (`environment-run.spec.ts` gives it 4 requests in 6
// seconds): no test waits inside, and the pace holds over the new process that follows a failed test.
import { test, topic } from '../fixtures/environment';

const atMostThree = topic('Checks', 'Pace', 'It keeps the pace', 3);

// shorter than the wait before each test
test.describe.configure({ timeout: 4_000 });

test('the first test', atMostThree, async ({ request }) => {
  for (let count = 0; count < 3; count += 1) await request.get('/gifts/stats');
});

test('more API requests than the test names', atMostThree, async ({ request }) => {
  for (let count = 0; count < 4; count += 1)
    await request.get('/gifts/stats').catch(() => undefined);
});

// as many as the first test: with fewer, the requests of the old process leave the window without a wait
test('a test in a new process', atMostThree, async ({ request }) => {
  for (let count = 0; count < 3; count += 1) await request.get('/gifts/stats');
});
