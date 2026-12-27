import { createSign } from 'node:crypto';

type ServiceAccount = { client_email?: string; private_key?: string };
export type SheetsAppendInput = {
  credentialJson: string;
  spreadsheetId: string;
  range: string;
  values: unknown[][];
};

function base64url(value: string | Buffer) {
  return Buffer.from(value).toString('base64url');
}

export async function appendGoogleSheetRows(
  input: SheetsAppendInput,
  fetcher: typeof fetch = fetch,
) {
  let account: ServiceAccount;
  try { account = JSON.parse(input.credentialJson) as ServiceAccount; }
  catch { throw new Error('Google service account credential must be valid JSON.'); }
  if (!account.client_email || !account.private_key) throw new Error('Google service account credential is missing client_email or private_key.');
  if (!input.spreadsheetId.trim() || input.spreadsheetId.length > 200) throw new Error('Google Sheets spreadsheet ID is invalid.');
  if (!/^[A-Za-z0-9_ ]{1,100}(?:![A-Z]{1,3}[1-9]?[0-9]*(?::[A-Z]{1,3}[1-9]?[0-9]*)?)?$/.test(input.range)) {
    throw new Error('Google Sheets range must be a valid sheet name or A1 range.');
  }
  if (!Array.isArray(input.values) || input.values.length < 1 || input.values.length > 500 ||
      input.values.some((row) => !Array.isArray(row) || row.length > 100 ||
        row.some((cell) => cell !== null && !['string', 'number', 'boolean'].includes(typeof cell)))) {
    throw new Error('Google Sheets values must be a 2D array with up to 500 rows and 100 scalar cells per row.');
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const unsigned = `${header}.${claims}`;
  let signature: string;
  try {
    const signer = createSign('RSA-SHA256');
    signer.update(unsigned);
    signer.end();
    signature = signer.sign(account.private_key, 'base64url');
  } catch {
    throw new Error('Google service account private key could not sign an access token.');
  }
  const assertion = `${unsigned}.${signature}`;
  const tokenResponse = await fetcher('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  let tokenData: any;
  try { tokenData = await tokenResponse.json(); }
  catch { throw new Error('Google OAuth returned an invalid response.'); }
  if (!tokenResponse.ok || typeof tokenData.access_token !== 'string') {
    throw new Error('Google OAuth could not issue a Sheets access token.');
  }

  const url = new URL(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(input.spreadsheetId)}/values/${encodeURIComponent(input.range)}:append`,
  );
  url.searchParams.set('valueInputOption', 'USER_ENTERED');
  url.searchParams.set('insertDataOption', 'INSERT_ROWS');
  const appendResponse = await fetcher(url.toString(), {
    method: 'POST',
    headers: {
      authorization: `Bearer ${tokenData.access_token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ values: input.values }),
    signal: AbortSignal.timeout(20_000),
  });
  let result: any;
  try { result = await appendResponse.json(); }
  catch { throw new Error('Google Sheets API returned an invalid response.'); }
  if (!appendResponse.ok) {
    const reason = typeof result?.error?.message === 'string' ? result.error.message : `HTTP ${appendResponse.status}`;
    throw new Error(`Google Sheets append failed: ${reason.slice(0, 300)}`);
  }
  return {
    spreadsheetId: input.spreadsheetId,
    updatedRange: result?.updates?.updatedRange ?? input.range,
    updatedRows: Number(result?.updates?.updatedRows ?? 0),
    updatedCells: Number(result?.updates?.updatedCells ?? 0),
  };
}
