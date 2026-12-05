import test from 'node:test';
import assert from 'node:assert/strict';
import { describeRule, isSchedulable, ruleLine, rulesForMode, timedFirst } from '../../web-dashboard/src/utils/scheduling.ts';

const base = {
  phase: 'enrollment' as const,
  offset_days: 0,
  time_of_day: null,
  window_start: '09:00:00',
  window_end: '12:00:00',
  recurrence: 'daily',
  recurrence_end_offset_days: 14,
  prompts_per_day: 1,
  min_gap_minutes: null,
  expiry_minutes: 90,
};

test('a daily random window reads as plain words', () => {
  assert.deepEqual(describeRule(base), {
    when: 'From the day they join',
    time: 'Random time 09:00–12:00',
    repeat: 'Every day · 14 days',
    expiry: 'Open for 90 min',
  });
});

test('a single fixed prompt on a later day', () => {
  const d = describeRule({ ...base, offset_days: 6, time_of_day: '07:30:00', recurrence: 'none', expiry_minutes: null });
  assert.equal(d.when, 'On day 7 after joining');
  assert.equal(d.time, 'At 07:30');
  assert.equal(d.repeat, 'Once');
  assert.equal(d.expiry, null);
});

test('several prompts a day show the count and the gap', () => {
  const d = describeRule({ ...base, prompts_per_day: 4, min_gap_minutes: 60 });
  assert.equal(d.repeat, '4× per day, at least 60 min apart · 14 days');
});

test('event rules name the event', () => {
  assert.equal(describeRule({ ...base, phase: 'pre_intervention', offset_days: -3 }, 'Exam').when, '3 days before Exam');
  assert.equal(describeRule({ ...base, phase: 'post_intervention', offset_days: 1 }, 'Exam').when, '1 day after Exam');
  assert.equal(describeRule({ ...base, phase: 'post_intervention', offset_days: 0 }, 'Exam').when, 'On the day of Exam');
});

test('the one-line form is short enough for a list card', () => {
  assert.equal(ruleLine(base), 'Every day · 14 days · Random time 09:00–12:00');
});

test('withdrawn and archived participants are never scheduled', () => {
  assert.equal(isSchedulable({ status: 'active' }), true);
  assert.equal(isSchedulable({ status: null }), true);
  assert.equal(isSchedulable({ status: 'withdrawn' }), false);
  assert.equal(isSchedulable({ status: 'archived' }), false);
});

test('only the rules the study start type actually runs are counted', () => {
  const rules = [{ phase: 'enrollment' as const }, { phase: 'pre_intervention' as const }, { phase: 'post_intervention' as const }];
  assert.deepEqual(rulesForMode(rules, 'enrollment').map((r) => r.phase), ['enrollment']);
  assert.deepEqual(rulesForMode(rules, 'anchor_event').map((r) => r.phase), ['pre_intervention', 'post_intervention']);
  assert.deepEqual(rulesForMode(rules, 'manual'), []);
  assert.deepEqual(rulesForMode(rules, undefined).map((r) => r.phase), ['enrollment']);
});

test('surveys participants start themselves are offered a schedule last', () => {
  const surveys = [{ id: 'note', trigger_type: 'event' }, { id: 'daily', trigger_type: 'scheduled' }];
  assert.deepEqual(timedFirst(surveys).map((s) => s.id), ['daily', 'note']);
});
