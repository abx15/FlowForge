export type GitHubDispatchInput = {
  token: string;
  owner: string;
  repository: string;
  eventType: string;
  clientPayload: Record<string, unknown>;
};

export async function dispatchGitHubRepositoryEvent(
  input: GitHubDispatchInput,
  fetcher: typeof fetch = fetch,
) {
  if (!input.token.trim()) throw new Error('GitHub credential is empty.');
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(input.owner)) throw new Error('GitHub owner is invalid.');
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(input.repository)) throw new Error('GitHub repository name is invalid.');
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(input.eventType)) throw new Error('GitHub dispatch event type is invalid.');

  const response = await fetcher(
    `https://api.github.com/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.repository)}/dispatches`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${input.token}`,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
        'x-github-api-version': '2022-11-28',
      },
      body: JSON.stringify({ event_type: input.eventType, client_payload: input.clientPayload }),
      signal: AbortSignal.timeout(20_000),
    },
  );
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`GitHub repository dispatch failed with HTTP ${response.status}: ${detail || 'No response body'}`);
  }
  return { repository: `${input.owner}/${input.repository}`, eventType: input.eventType, httpStatus: response.status };
}
