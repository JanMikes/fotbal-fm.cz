import { describe, it, expect, vi, afterEach } from 'vitest';
import { responseExcerpt, sportbmLogin, toShirtNumber } from '../../lib/sportbm.js';

describe('toShirtNumber', () => {
  it.each([
    [9, 9],
    ['9', 9],
    ['15', 15],
  ])('reads %j as %j', (input, expected) => {
    expect(toShirtNumber(input)).toBe(expected);
  });

  it.each([null, undefined, '', 0, '0', '7A', 'abc', 1.5, -3])('treats %j as no number', (input) => {
    expect(toShirtNumber(input)).toBeNull();
  });
});

describe('responseExcerpt', () => {
  it('collapses whitespace', async () => {
    expect(await responseExcerpt(new Response('  {"detail":\n  "blocked"}  '))).toBe('{"detail": "blocked"}');
  });

  it('truncates long bodies', async () => {
    expect(await responseExcerpt(new Response('x'.repeat(500)), 10)).toBe(`${'x'.repeat(10)}…`);
  });

  it('returns an empty string for an empty body', async () => {
    expect(await responseExcerpt(new Response(null, { status: 400 }))).toBe('');
  });
});

describe('sportbmLogin', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('carries the SportBM error body into the thrown error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      '{"non_field_errors":["academy account FK Frýdek-Místek has been blocked"]}',
      { status: 400, statusText: 'Bad Request' },
    )));

    await expect(sportbmLogin('user', 'pass')).rejects.toThrow(
      'SportBM login failed: 400 Bad Request - {"non_field_errors":["academy account FK Frýdek-Místek has been blocked"]}',
    );
  });

  it('keeps the bare status when the body is empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 400, statusText: 'Bad Request' })));

    await expect(sportbmLogin('user', 'pass')).rejects.toThrow(/^SportBM login failed: 400 Bad Request$/);
  });

  it('returns the session cookies on success', async () => {
    const headers = new Headers();
    headers.append('Set-Cookie', 'sessionid=abc; Path=/; HttpOnly');
    headers.append('Set-Cookie', 'csrftoken=def; Path=/');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200, headers })));

    await expect(sportbmLogin('user', 'pass')).resolves.toBe('sessionid=abc; csrftoken=def');
  });
});
