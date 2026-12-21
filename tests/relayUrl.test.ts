import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { normalizeRelayUrl, isValidRelayUrl, relayMediaUrl } from '../src/lib/live/relayUrl';
import {
  configureMediaRelay,
  getRelayMediaUrl,
  resetMediaRelayState,
  setSameOriginRelayAvailable,
} from '../src/lib/live/mediaRelay';
import { getOutputUrl as getAppOutputUrl } from '../src/lib/output';
import { normalizeAppData } from '../src/lib/storage/normalize';
import { defaultSettings } from '../src/lib/defaults';
import { isLoopbackObsAddress } from '../src/lib/obs/controller';

describe('normalizeRelayUrl', () => {
  it('normalises ws, wss, http, https and bare host:port inputs', () => {
    expect(normalizeRelayUrl('ws://127.0.0.1:4173')).toMatchObject({
      wsUrl: 'ws://127.0.0.1:4173/live',
      httpBase: 'http://127.0.0.1:4173',
    });
    expect(normalizeRelayUrl('127.0.0.1:4173')).toMatchObject({
      wsUrl: 'ws://127.0.0.1:4173/live',
      httpBase: 'http://127.0.0.1:4173',
    });
    expect(normalizeRelayUrl('http://localhost:4173/')).toMatchObject({
      wsUrl: 'ws://localhost:4173/live',
      httpBase: 'http://localhost:4173',
    });
    expect(normalizeRelayUrl('wss://relay.example.com/live')).toMatchObject({
      wsUrl: 'wss://relay.example.com/live',
      httpBase: 'https://relay.example.com',
    });
    expect(normalizeRelayUrl('https://relay.example.com/')).toMatchObject({
      wsUrl: 'wss://relay.example.com/live',
      httpBase: 'https://relay.example.com',
    });
  });

  it('rejects empty or unsupported relay inputs', () => {
    expect(normalizeRelayUrl('')).toBeNull();
    expect(normalizeRelayUrl('   ')).toBeNull();
    expect(normalizeRelayUrl(null)).toBeNull();
    expect(normalizeRelayUrl(undefined)).toBeNull();
    expect(normalizeRelayUrl('ftp://127.0.0.1:4173')).toBeNull();
    expect(normalizeRelayUrl('not a url')).toBeNull();
    expect(isValidRelayUrl('')).toBe(true);
    expect(isValidRelayUrl('ws://127.0.0.1:4173')).toBe(true);
    expect(isValidRelayUrl('ftp://127.0.0.1')).toBe(false);
  });

  it('builds media URLs from the HTTP base', () => {
    const endpoint = normalizeRelayUrl('ws://127.0.0.1:4173')!;
    expect(relayMediaUrl(endpoint, 'asset-1')).toBe('http://127.0.0.1:4173/live/media/asset-1');
  });
});

describe('output URL with relay', () => {
  it('keeps the existing output route and appends an encoded relay parameter', () => {
    const base = `${window.location.origin}${window.location.pathname}#/output`;
    expect(getAppOutputUrl()).toBe(base);
    expect(getAppOutputUrl('')).toBe(base);
    expect(getAppOutputUrl('   ')).toBe(base);
    expect(getAppOutputUrl('ftp://bad')).toBe(base);
    expect(getAppOutputUrl('ws://127.0.0.1:4173')).toBe(
      `${base}?relay=${encodeURIComponent('ws://127.0.0.1:4173')}`,
    );
  });
});

describe('media relay configuration', () => {
  beforeEach(() => {
    configureMediaRelay(null);
    setSameOriginRelayAvailable(true);
    resetMediaRelayState();
  });
  afterEach(() => {
    configureMediaRelay(null);
    setSameOriginRelayAvailable(true);
    resetMediaRelayState();
  });

  it('uses the same-origin relay in auto mode and disables when absent', () => {
    expect(getRelayMediaUrl('abc')).toBe('/live/media/abc');
    setSameOriginRelayAvailable(false);
    expect(getRelayMediaUrl('abc')).toBeNull();
    setSameOriginRelayAvailable(true);
    expect(getRelayMediaUrl('abc')).toBe('/live/media/abc');
  });

  it('uses the configured relay base in custom mode', () => {
    configureMediaRelay('ws://127.0.0.1:4173');
    expect(getRelayMediaUrl('abc')).toBe('http://127.0.0.1:4173/live/media/abc');
    // A same-origin probe failure must not disable an explicitly configured relay.
    setSameOriginRelayAvailable(false);
    expect(getRelayMediaUrl('abc')).toBe('http://127.0.0.1:4173/live/media/abc');
  });

  it('encodes media ids and supports https relays', () => {
    configureMediaRelay('wss://relay.example.com');
    expect(getRelayMediaUrl('a b/c')).toBe('https://relay.example.com/live/media/a%20b%2Fc');
  });
});

describe('settings normalisation and OBS loopback helper', () => {
  it('defaults and preserves relayUrl in settings', () => {
    expect(defaultSettings().relayUrl).toBe('');
    expect(normalizeAppData({}).settings.relayUrl).toBe('');
    expect(
      normalizeAppData({ settings: { relayUrl: 'ws://127.0.0.1:4173' } }).settings.relayUrl,
    ).toBe('ws://127.0.0.1:4173');
  });

  it('recognises loopback OBS addresses', () => {
    for (const address of [
      '127.0.0.1',
      '127.0.0.2',
      'localhost',
      'LOCALHOST',
      '::1',
      '[::1]',
      '',
    ]) {
      expect(isLoopbackObsAddress(address), address).toBe(true);
    }
    for (const address of ['192.168.1.20', '10.0.0.5', 'obs.local', '128.0.0.1', 'example.com']) {
      expect(isLoopbackObsAddress(address), address).toBe(false);
    }
  });
});
