import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getNetworkFormSettings,
  getPortForTlsChange,
} from '../src/components/networkFormSettings.ts';

test('new networks default to TLS enabled and API-SSL port 8729', () => {
  assert.deepEqual(getNetworkFormSettings(), {
    useTls: true,
    port: '8729',
  });
  assert.deepEqual(getNetworkFormSettings(null), {
    useTls: true,
    port: '8729',
  });
});

test('TLS toggling switches only between the TLS and plaintext default ports', () => {
  assert.equal(getPortForTlsChange('8729', false), '8728');
  assert.equal(getPortForTlsChange('8728', true), '8729');
});

test('TLS toggling preserves custom ports', () => {
  assert.equal(getPortForTlsChange('9000', false), '9000');
  assert.equal(getPortForTlsChange('9000', true), '9000');
});

test('editing preserves saved TLS and port settings', () => {
  assert.deepEqual(getNetworkFormSettings({ port: 9000, useTls: true }), {
    port: '9000',
    useTls: true,
  });
  assert.deepEqual(getNetworkFormSettings({ port: 8728, useTls: false }), {
    port: '8728',
    useTls: false,
  });
  assert.deepEqual(getNetworkFormSettings({ port: 8729, useTls: undefined }), {
    port: '8729',
    useTls: false,
  });
});
