// A run that reaches its time limit while a read is open (`environment-run.spec.ts` gives it a short limit).
import { test } from '../fixtures/environment';

test('a read that is open at the time limit', async ({ request }) => {
  await request.get('/drip');
});

test('a test the run does not reach', () => undefined);
