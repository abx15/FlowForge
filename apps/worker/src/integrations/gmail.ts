type GmailOAuthCredential = { client_id?: string; client_secret?: string; refresh_token?: string };
export type GmailSendInput = { credentialJson: string; to: string; subject: string; body: string };

export async function sendGmailMessage(input: GmailSendInput, fetcher: typeof fetch = fetch) {
  let credential: GmailOAuthCredential;
  try { credential = JSON.parse(input.credentialJson) as GmailOAuthCredential; }
  catch { throw new Error('Gmail OAuth credential must be valid JSON.'); }
  if (!credential.client_id || !credential.client_secret || !credential.refresh_token) {
    throw new Error('Gmail OAuth credential requires client_id, client_secret, and refresh_token.');
  }
  if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(input.to) || input.to.length > 254) {
    throw new Error('Gmail recipient address is invalid.');
  }
  if (!input.subject.trim() || input.subject.length > 998 || /[\r\n]/.test(input.subject)) {
    throw new Error('Gmail subject is empty, too long, or contains a line break.');
  }
  if (!input.body.trim() || input.body.length > 50_000) throw new Error('Gmail message body must contain up to 50,000 characters.');

  const tokenResponse = await fetcher('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: credential.client_id,
      client_secret: credential.client_secret,
      refresh_token: credential.refresh_token,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(20_000),
  });
  let tokenData: any;
  try { tokenData = await tokenResponse.json(); }
  catch { throw new Error('Google OAuth returned an invalid response.'); }
  if (!tokenResponse.ok || typeof tokenData.access_token !== 'string') {
    throw new Error('Google OAuth could not refresh the Gmail access token.');
  }

  const message = [
    `To: ${input.to}`,
    `Subject: ${input.subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    input.body.replace(/\r?\n/g, '\r\n'),
  ].join('\r\n');
  const raw = Buffer.from(message, 'utf8').toString('base64url');
  const response = await fetcher('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${tokenData.access_token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ raw }),
    signal: AbortSignal.timeout(20_000),
  });
  let result: any;
  try { result = await response.json(); }
  catch { throw new Error('Gmail API returned an invalid response.'); }
  if (!response.ok || typeof result.id !== 'string') {
    const reason = typeof result?.error?.message === 'string' ? result.error.message : `HTTP ${response.status}`;
    throw new Error(`Gmail send failed: ${reason.slice(0, 300)}`);
  }
  return { messageId: result.id, threadId: typeof result.threadId === 'string' ? result.threadId : null, recipient: input.to };
}
