import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

// Execute the actual workflow script with an isolated GitHub API mock.
const workflow = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
const script = workflow.split('          script: |\n')[1].split('\n').map(line => line.replace(/^ {12}/, '')).join('\n');
const run = new (Object.getPrototypeOf(async function () {}).constructor)('github', 'context', 'core', 'Date', script);

async function simulate({ event = 'schedule', now = '2026-12-07T16:25:00Z', production = 'old', eligible = 'noon', source = 'later', comparison = 'ahead', missing = false, errorStatus } = {}) {
  const calls = [];
  const notices = [];
  const record = (name, result) => async input => { calls.push({ name, input }); return result; };
  const github = { rest: {
    git: {
      getRef: async input => {
        calls.push({ name: 'getRef', input });
        if (input.ref === 'heads/production' && (missing || errorStatus)) throw Object.assign(new Error('API error'), { status: errorStatus || 404 });
        return { data: { object: { sha: input.ref === 'heads/main' ? source : production } } };
      },
      createRef: record('createRef', {}), updateRef: record('updateRef', {}),
    },
    repos: {
      listCommits: record('listCommits', { data: eligible ? [{ sha: eligible }] : [] }),
      compareCommitsWithBasehead: record('compare', { data: { status: comparison } }),
    },
  } };
  class Clock extends Date { constructor(value = now) { super(value); } }
  await run(github, { repo: { owner: 'owner', repo: 'hub' }, eventName: event }, { notice: message => notices.push(message) }, Clock);
  return { calls, notices };
}

test('recovery publishes only commits eligible at 12h, despite newer main commits', async () => {
  const { calls } = await simulate();
  assert.equal(calls.find(c => c.name === 'listCommits').input.until, '2026-12-07T15:00:00.000Z');
  assert.deepEqual(calls.find(c => c.name === 'updateRef').input, { owner: 'owner', repo: 'hub', ref: 'heads/production', sha: 'noon', force: false });
});
test('18h recovery uses the evening cutoff', async () => {
  const { calls } = await simulate({ now: '2026-12-07T22:27:00Z' });
  assert.equal(calls.find(c => c.name === 'listCommits').input.until, '2026-12-07T21:00:00.000Z');
});
test('retries do not redeploy an already published batch', async () => {
  const { calls } = await simulate({ production: 'noon' });
  assert.equal(calls.some(c => ['compare', 'createRef', 'updateRef'].includes(c.name)), false);
});
test('scheduled recovery never rolls back a newer manual release', async () => {
  const { calls } = await simulate({ comparison: 'behind' });
  assert.equal(calls.some(c => c.name === 'updateRef'), false);
});
test('manual publication explicitly selects current main', async () => {
  const { calls } = await simulate({ event: 'workflow_dispatch' });
  assert.equal(calls.some(c => c.name === 'listCommits'), false);
  assert.equal(calls.find(c => c.name === 'updateRef').input.sha, 'later');
});
test('divergent production is preserved', async () => {
  await assert.rejects(simulate({ comparison: 'diverged' }), /divergiram/);
});
test('a missing production branch is created at the selected batch', async () => {
  const { calls } = await simulate({ missing: true });
  assert.equal(calls.find(c => c.name === 'createRef').input.sha, 'noon');
});
test('an API failure cannot be mistaken for a missing branch', async () => {
  await assert.rejects(simulate({ errorStatus: 403 }), /API error/);
});
test('an empty eligible batch does not change production', async () => {
  const { calls } = await simulate({ eligible: null });
  assert.equal(calls.some(c => ['createRef', 'updateRef'].includes(c.name)), false);
});
for (const now of ['2026-12-07T14:59:00Z', '2026-12-12T16:00:00Z', '2026-12-13T22:00:00Z']) {
  test(`no scheduled publication outside business windows: ${now}`, async () => {
    const { calls } = await simulate({ now });
    assert.equal(calls.some(c => ['listCommits', 'createRef', 'updateRef'].includes(c.name)), false);
  });
}
test('workflow retains a recovery trigger outside the top of the hour', () => {
  assert.match(workflow, /cron: '7,27,47 15-23 \* \* 1-5'/);
  assert.match(workflow, /cancel-in-progress: false/);
});
