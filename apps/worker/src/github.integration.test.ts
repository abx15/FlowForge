import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchGitHubRepositoryEvent } from './integrations/github';

test('dispatches a repository event with the expected payload and API headers', async () => {
  let request: any;
  const result = await dispatchGitHubRepositoryEvent({
    token: 'github-test-token',
    owner: 'flowforge',
    repository: 'automation',
    eventType: 'workflow.completed',
    clientPayload: { executionId: 'exec-1', nodeId: 'node-1' },
  }, async (url, init) => {
    request = { url, init };
    return new Response(null, { status: 204 });
  });
  assert.equal(request.url, 'https://api.github.com/repos/flowforge/automation/dispatches');
  assert.equal(request.init.headers.authorization, 'Bearer github-test-token');
  assert.equal(request.init.headers['x-github-api-version'], '2022-11-28');
  assert.deepEqual(JSON.parse(request.init.body), {
    event_type: 'workflow.completed',
    client_payload: { executionId: 'exec-1', nodeId: 'node-1' },
  });
  assert.deepEqual(result, { repository: 'flowforge/automation', eventType: 'workflow.completed', httpStatus: 204 });
});

test('rejects invalid repository dispatch inputs before making a request', async () => {
  await assert.rejects(
    () => dispatchGitHubRepositoryEvent({
      token: 'token', owner: 'bad owner', repository: 'repo', eventType: 'done', clientPayload: {},
    }, async () => { throw new Error('fetch should not run'); }),
    /owner is invalid/,
  );
});

test('surfaces GitHub API errors without returning the token', async () => {
  await assert.rejects(
    () => dispatchGitHubRepositoryEvent({
      token: 'secret-token', owner: 'flowforge', repository: 'automation', eventType: 'done', clientPayload: {},
    }, async () => new Response('Resource not accessible by integration', { status: 403 })),
    /HTTP 403/,
  );
});
