import test from 'node:test';
import assert from 'node:assert/strict';
import { describeAction, describePipedText } from '../../web-dashboard/src/utils/readableText.ts';
import { formatDate, formatShortDateTime, setDisplayPreferences } from '../../web-dashboard/src/utils/format.ts';

test('activity codes read as sentences', () => {
  assert.equal(describeAction('study.published'), 'Study published');
  assert.equal(describeAction('safety_alert.acknowledged'), 'Safety alert acknowledged');
  assert.equal(describeAction('survey.test_on_me'), 'Test survey sent to yourself');
  assert.equal(describeAction('thing.new_code'), 'Thing new code');
});

test('already readable actions are left alone', () => {
  assert.equal(describeAction('Data exported'), 'Data exported');
});

test('answer piping tokens are explained', () => {
  assert.equal(describePipedText('You rated {{q3}}/5.'), 'You rated [answer to Q3]/5.');
  assert.equal(describePipedText('No tokens'), 'No tokens');
});

test('dates use English month names', () => {
  setDisplayPreferences({ timeZone: 'UTC', hour12: false });
  const noon = new Date('2026-12-05T12:00:00Z');
  assert.equal(formatDate(noon), '5 Dec 2026');
  assert.match(formatShortDateTime(noon), /^5 Dec,? (at )?12:00$/);
});
