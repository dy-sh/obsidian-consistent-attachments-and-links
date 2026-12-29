import type { App, TAbstractFile } from 'obsidian';

import { beforeAll, describe, expect, it, vi } from 'vitest';

import { Context } from '../../src/context.ts';
import { Settings } from '../../src/settings.ts';

vi.mock('obsidian', () => ({ Notice: vi.fn() }));

beforeAll(() => {
  vi.stubGlobal('window', { setTimeout: (action: () => void) => setTimeout(action, 0) });
});

const file = { path: 'a' } as unknown as TAbstractFile;

function createContext(errorCodes: string[]): { context: Context; rename: ReturnType<typeof vi.fn> } {
  const rename = vi.fn(() => {
    const code = errorCodes.shift();
    return code === undefined ? Promise.resolve() : Promise.reject(Object.assign(new Error(code), { code }));
  });
  const app = { fileManager: { runAsyncLinkUpdate: (action: () => Promise<void>) => action() }, vault: { rename } };
  return { context: new Context(app as unknown as App, new Settings(null)), rename };
}

describe('moving a file', () => {
  it('waits while another program uses it', async () => {
    const { context, rename } = createContext(['EBUSY', 'EPERM']);
    await context.move(file, 'x');
    expect(rename).toHaveBeenCalledTimes(3);
  });

  it('gives up at once when the error is another one', async () => {
    const { context, rename } = createContext(['ENOENT']);
    await expect(context.move(file, 'x')).rejects.toThrow('ENOENT');
    expect(rename).toHaveBeenCalledTimes(1);
    expect(context.silentUpdateCount).toBe(0);
  });
});
