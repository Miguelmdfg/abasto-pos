import { describe, expect, it, vi } from 'vitest';
import { isNetworkError, withRetry } from './network-retry';

describe('withRetry', () => {
  it('returns the first successful result', async () => {
    await expect(withRetry(async () => 'ok', { attempts: 3, delayMs: 0 })).resolves.toBe('ok');
  });

  it('retries transient failures and succeeds', async () => {
    vi.stubGlobal('window', { setTimeout });
    const operation = vi.fn()
      .mockRejectedValueOnce(new Error('temporary'))
      .mockResolvedValueOnce('recovered');

    await expect(withRetry(operation, { attempts: 2, delayMs: 0 })).resolves.toBe('recovered');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('throws the last error after exhausting attempts', async () => {
    vi.stubGlobal('window', { setTimeout });
    await expect(withRetry(async () => {
      throw new Error('unavailable');
    }, { attempts: 2, delayMs: 0 })).rejects.toThrow('unavailable');
  });

  it('recognizes browser network failures', () => {
    expect(isNetworkError(new Error('Failed to fetch'))).toBe(true);
    expect(isNetworkError(new Error('Invalid login credentials'))).toBe(false);
  });

  it('can stop retrying network failures', async () => {
    vi.stubGlobal('window', { setTimeout });
    const operation = vi.fn().mockRejectedValue(new Error('Failed to fetch'));

    await expect(withRetry(operation, {
      attempts: 3,
      delayMs: 0,
      shouldRetry: (error) => !isNetworkError(error),
    })).rejects.toThrow('Failed to fetch');
    expect(operation).toHaveBeenCalledTimes(1);
  });
});
