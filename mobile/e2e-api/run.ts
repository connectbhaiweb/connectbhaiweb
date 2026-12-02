import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { check, client, fails, ok, OTP, rows, skip } from './harness';
import { authFlows } from './auth';
import { leadFlows } from './leads';
import { moneyFlows } from './money';
import { accountFlows } from './account';

async function main() {
  const only = (process.env.FLOWS || 'auth,leads,money,account').split(',');
  const state = only.includes('auth') ? await authFlows() : { customerPhone: '' };
  if (only.includes('leads')) await leadFlows(state);
  if (only.includes('money')) await moneyFlows(state);
  if (only.includes('account')) await accountFlows(state);
  void check; void client; void fails; void ok; void OTP; void skip;
  const out = join(__dirname, 'last-run.json');
  writeFileSync(out, JSON.stringify(rows, null, 2));
  const n = (r: string) => rows.filter((x) => x.result === r).length;
  console.log(`\nPASS ${n('PASS')}  FAIL ${n('FAIL')}  NOT TESTED ${n('NOT TESTED')}  (details: ${out})`);
  process.exit(n('FAIL') ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(2);
});
