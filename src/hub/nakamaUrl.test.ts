import { describe, expect, it } from 'vitest';
import { LOCAL_NAKAMA_URL, nakamaUrlFor } from './nakamaUrl';

// XREPO-003: a production build never talks to Nakama on the player's own machine.
describe('Nakama URL', () => {
  it('uses VITE_NAKAMA_URL whenever it is set', () => {
    expect(nakamaUrlFor({ envUrl: 'https://nk.example.com/', prod: true, origin: 'https://play.example.com' })).toBe('https://nk.example.com');
    expect(nakamaUrlFor({ envUrl: 'http://127.0.0.1:7350', prod: false, origin: 'http://127.0.0.1:5173' })).toBe('http://127.0.0.1:7350');
  });

  it('uses the page origin in a production build without it', () => {
    expect(nakamaUrlFor({ prod: true, origin: 'https://play.example.com' })).toBe('https://play.example.com');
  });

  it('treats an empty VITE_NAKAMA_URL as the page origin', () => {
    expect(nakamaUrlFor({ envUrl: '', prod: true, origin: 'https://play.example.com' })).toBe('https://play.example.com');
    expect(nakamaUrlFor({ envUrl: '  ', prod: false, origin: 'http://127.0.0.1:5173' })).toBe('http://127.0.0.1:5173');
  });

  it('falls back to the local compose Nakama only under vite dev', () => {
    expect(nakamaUrlFor({ prod: false, origin: 'http://127.0.0.1:5173' })).toBe(LOCAL_NAKAMA_URL);
  });
});
