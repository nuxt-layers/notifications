import test from 'node:test';
import assert from 'node:assert/strict';
import { composeNotifications } from '../src/index.js';
test('mandatory persistence and authority are required', async()=>{
  await assert.rejects(composeNotifications({}), {code:'NOT_DEPENDENCY_REQUIRED'});
});
