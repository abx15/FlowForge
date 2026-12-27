import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { appendGoogleSheetRows } from './integrations/google-sheets';

function serviceAccountJson() {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return JSON.stringify({
    client_email: 'flowforge-sheets@example.iam.gserviceaccount.com',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  });
}

test('exchanges a service-account JWT and appends rows to Google Sheets', async () => {
  const requests: any[] = [];
  const result = await appendGoogleSheetRows({
    credentialJson: serviceAccountJson(),
    spreadsheetId: 'sheet-id-123',
    range: 'Orders!A1:C',
    values: [['order-1', 120, true]],
  }, async (url, init) => {
    requests.push({ url: String(url), init });
    if (requests.length === 1) return new Response(JSON.stringify({ access_token: 'temporary-access-token' }), { status: 200 });
    return new Response(JSON.stringify({ updates: { updatedRange: 'Orders!A1:C1', updatedRows: 1, updatedCells: 3 } }), { status: 200 });
  });
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, 'https://oauth2.googleapis.com/token');
  assert.match(requests[0].init.body.toString(), /jwt-bearer/);
  assert.match(requests[1].url, '/values/Orders!A1%3AC:append');
  assert.equal(requests[1].init.headers.authorization, 'Bearer temporary-access-token');
  assert.deepEqual(JSON.parse(requests[1].init.body), { values: [['order-1', 120, true]] });
  assert.deepEqual(result, { spreadsheetId: 'sheet-id-123', updatedRange: 'Orders!A1:C1', updatedRows: 1, updatedCells: 3 });
  assert.equal(JSON.stringify(result).includes('temporary-access-token'), false);
});

test('rejects invalid row data and malformed service-account credentials', async () => {
  await assert.rejects(() => appendGoogleSheetRows({
    credentialJson: '{}', spreadsheetId: 'sheet-id', range: 'Sheet1!A1', values: [['ok']],
  }), /missing client_email or private_key/);
  await assert.rejects(() => appendGoogleSheetRows({
    credentialJson: serviceAccountJson(), spreadsheetId: 'sheet-id', range: 'Sheet1!A1', values: ['not-a-row'] as any,
  }), /2D array/);
});
