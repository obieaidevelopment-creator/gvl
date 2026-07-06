import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parsePrd, toAdf } from '../src/prd_parse.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PRD = readFileSync(join(here, 'fixtures', 'sample-prd.txt'), 'utf8');

test('extracts objective', () => {
  const r = parsePrd(PRD);
  assert.match(r.objective, /create multiple CVIs/);
});

test('extracts functional requirement lines', () => {
  const r = parsePrd(PRD);
  assert.ok(r.functional.some((l) => /downloadable import template/i.test(l)));
  assert.ok(r.functional.some((l) => /CSV file upload/i.test(l)));
});

test('acceptance criteria is a clean checklist of requirements, not sub-headings or bullets', () => {
  const r = parsePrd(PRD);
  assert.match(r.acceptanceCriteria, /^- \[ \] /m);
  assert.match(r.acceptanceCriteria, /15 minutes/);                                  // NFR sentence included
  assert.ok(!/- \[ \] File Upload & Validation/.test(r.acceptanceCriteria));          // short sub-heading dropped
  assert.ok(!/Import Status & Error Reporting/.test(r.acceptanceCriteria));           // long sub-heading dropped
  assert.ok(!/- \[ \] \*/.test(r.acceptanceCriteria));                               // no stray bullet markers
  assert.match(r.acceptanceCriteria, /- \[ \] System must display a clear loading state during import\./);
});

test('toAdf returns a valid doc node', () => {
  const adf = toAdf('Hello world.');
  assert.equal(adf.type, 'doc');
  assert.equal(adf.version, 1);
  assert.equal(adf.content[0].type, 'paragraph');
});
