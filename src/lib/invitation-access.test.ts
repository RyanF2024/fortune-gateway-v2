import { describe, it, expect } from 'vitest';
import { invitationDestination } from './invitation-access';
describe('invitation navigation', () => {
  it('keeps the exact invitation on the same origin', () => {
    expect(invitationDestination('12345678-1234-4234-8234-123456789abc')).toBe('/invite?id=12345678-1234-4234-8234-123456789abc');
  });
  it('rejects external destinations and invalid identifiers', () => {
    expect(() => invitationDestination('https://example.com')).toThrow();
  });
});