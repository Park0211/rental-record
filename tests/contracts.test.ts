import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  conditionComparison,
  isValidDate,
  observationProblem,
  todayInZone,
} from '@rental-record/contracts';
import { readConfig } from '../apps/api/src/config.js';

describe('record meaning', () => {
  it('distinguishes an unrecorded item from an item that could not be inspected', () => {
    expect(observationProblem(null, 'Waiting for keys')).not.toBeNull();
    expect(observationProblem('not_checked', 'The door was locked.')).toBeNull();
    expect(observationProblem('no_issue', '')).toBeNull();
  });

  it('does not infer unchanged damage or a repair from two condition selections', () => {
    expect(conditionComparison('issue', 'issue')).toBe('review_notes');
    expect(conditionComparison('issue', 'no_issue')).toBe('changed');
    expect(conditionComparison('not_checked', 'no_issue')).toBe('unavailable');
    expect(conditionComparison(null, 'no_issue')).toBe('unrecorded');
  });
});

describe('dates', () => {
  it.each(['2025-02-29', '2025-02-30', '2025-13-01', '2025-2-01', 'invalid'])(
    'rejects the invalid calendar date %s',
    (date) => {
      expect(isValidDate(date)).toBe(false);
    },
  );

  it('accepts a leap day only in a leap year', () => {
    expect(isValidDate('2024-02-29')).toBe(true);
    expect(isValidDate('2025-02-28')).toBe(true);
  });

  it('calculates today in the property time zone at a UTC date boundary', () => {
    const instant = new Date('2025-01-01T03:00:00.000Z');
    expect(todayInZone('America/New_York', instant)).toBe('2024-12-31');
    expect(todayInZone('Asia/Seoul', instant)).toBe('2025-01-01');
  });
});

describe('runtime boundaries', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('reads the current Supabase API key names', () => {
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'public-key');
    vi.stubEnv('SUPABASE_SECRET_KEY', 'secret-key');
    const config = readConfig({
      mode: 'supabase',
      databaseUrl: 'postgresql://localhost/test',
      supabaseUrl: 'https://test.supabase.co',
    });
    expect(config.supabaseAnonKey).toBe('public-key');
    expect(config.supabaseServiceKey).toBe('secret-key');
  });

  it('names the missing Supabase environment variable', () => {
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', '');
    vi.stubEnv('SUPABASE_ANON_KEY', '');
    expect(() =>
      readConfig({
        mode: 'supabase',
        databaseUrl: 'postgresql://localhost/test',
        supabaseUrl: 'https://test.supabase.co',
        supabaseServiceKey: 'secret-key',
      }),
    ).toThrow(/SUPABASE_PUBLISHABLE_KEY or SUPABASE_ANON_KEY/);
  });

  it('refuses production demo mode', () => {
    expect(() => readConfig({ mode: 'demo', isProduction: true })).toThrow(/Demo mode/);
  });

  it('refuses to expose demo mode through a public bind address', () => {
    expect(() => readConfig({ mode: 'demo', isProduction: false, host: '0.0.0.0' })).toThrow(
      /loopback/,
    );
  });

  it('refuses a non-local application origin in demo mode', () => {
    expect(() =>
      readConfig({
        mode: 'demo',
        isProduction: false,
        host: '127.0.0.1',
        appUrl: 'https://example.com',
      }),
    ).toThrow(/localhost|loopback/);
  });
});
