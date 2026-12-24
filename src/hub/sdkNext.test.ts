/**
 * The words and the news this module takes from the SDK, on a stand-in for each SDK it can meet: one with
 * every text, one with only the first of them, and one with none (0.16.1).
 */
import type { HubSdk, InitResult } from '@metaverse/hub-sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { announceEarned, importResultText, importText, newItems, sessionEndedText, type ImportOffer } from './sdkNext';

const sdk = vi.hoisted(() => ({ SESSION_ENDED_TEXT: undefined, IMPORT_TEXT: undefined, announceEarned: undefined }) as Record<string, unknown>);
vi.mock('@metaverse/hub-sdk', () => ({
  get SESSION_ENDED_TEXT() { return sdk.SESSION_ENDED_TEXT; },
  get IMPORT_TEXT() { return sdk.IMPORT_TEXT; },
  get announceEarned() { return sdk.announceEarned; },
}));

afterEach(() => void Object.assign(sdk, { SESSION_ENDED_TEXT: undefined, IMPORT_TEXT: undefined, announceEarned: undefined }));

it('the end of the session: "saved" only when it is, and a page from after the sign-out has its own words', () => {
  sdk.SESSION_ENDED_TEXT = { saved: 'saved', device: 'device', loaded: 'loaded' };
  expect(sessionEndedText({ savesContinue: true }, true)).toBe('saved');
  expect(sessionEndedText({ savesContinue: true }, false)).toBe('device');
  expect(sessionEndedText({ savesContinue: false }, true)).toBe('device');
  expect(sessionEndedText({ savesContinue: false, atLoad: true }, false)).toBe('loaded');
  sdk.SESSION_ENDED_TEXT = { saved: 'saved', device: 'device' };
  expect(sessionEndedText({ savesContinue: false, atLoad: true }, false)).toBe('device');
  sdk.SESSION_ENDED_TEXT = undefined;
  expect(sessionEndedText({ savesContinue: true }, true)).toBe('');
});

describe('the question about this browser\'s progress', () => {
  const offer = { accountName: 'Ada' } as ImportOffer;
  const question = (o: ImportOffer) => `Add to ${o.accountName}?`;
  const words = { accept: 'Yes', decline: 'No', later: 'Later', imported: 'In.', pending: 'Half.', failed: 'Out.' };

  it('is all in the SDK\'s words, the third answer and the results too', () => {
    sdk.IMPORT_TEXT = { question, ...words };
    expect(importText(offer)).toEqual({ question: 'Add to Ada?', accept: 'Yes', adding: 'Adding…', decline: 'No', later: 'Later' });
    expect((['imported', 'pending', 'failed'] as const).map(importResultText)).toEqual(['In.', 'Half.', 'Out.']);
  });

  it('has words for what an SDK leaves out', () => {
    sdk.IMPORT_TEXT = { question, accept: 'Yes', decline: 'No' };
    expect(importText(offer)).toEqual({ question: 'Add to Ada?', accept: 'Yes', adding: 'Adding…', decline: 'No', later: 'Not now' });
    expect(importResultText('pending')).toMatch(/next visit/);
  });
});

it('an item that `init` itself brought is new, although `init.items` has it', async () => {
  const seen: unknown[] = [];
  sdk.announceEarned = async (_api: unknown, init: InitResult) => void seen.push(init.items);
  const init = { items: ['staff', 'pet'], newItems: ['pet'] } as unknown as InitResult;
  expect(newItems(init)).toEqual(['pet']);
  await announceEarned({} as HubSdk, init, () => {}, ['pet']);
  // An SDK without that field.
  await announceEarned({} as HubSdk, { items: ['staff', 'pet'] } as InitResult, () => {}, ['pet']);
  expect(seen).toEqual([['staff'], ['staff', 'pet']]);
  expect(newItems({ newItems: 'pet' } as unknown as InitResult)).toEqual([]);
});
