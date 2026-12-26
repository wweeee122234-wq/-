import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

// Static & structural assertions verifying the Dirty Dozen security invariants in firestore.rules
const rules = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('firestore.rules enforces global default deny catch-all', () => {
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules enforces email_verified on verified writes and admin email check', () => {
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /request\.auth\.token\.email == 'wweeee122234@gmail\.com'/);
});

test('firestore.rules enforces strict ID regex and size guards', () => {
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
});

test('firestore.rules isolates PII and enforces owner-scoped orders list queries', () => {
  assert.match(rules, /match \/private\/info/);
  assert.match(rules, /allow get: if isValidId\(userId\) && \(isOwner\(userId\) \|\| isAdmin\(\)\);/);
  assert.match(rules, /allow list: if isVerifiedUser\(\)\s*&& \(existing\(\)\.ownerId == request\.auth\.uid \|\| isAdmin\(\)\);/);
});

test('firestore.rules locks immutable fields, timestamps, and terminal order states', () => {
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rules, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rules, /!\(existing\(\)\.status in \['completed', 'cancelled'\]\)/);
});

test('firestore.rules isolates owner chatThreads and enforces existsAfter on messages subcollection', () => {
  assert.match(rules, /match \/chatThreads\/\{threadId\}/);
  assert.match(rules, /match \/messages\/\{messageId\}/);
  assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\/chatThreads\/\$\(threadId\)\)/);
});

