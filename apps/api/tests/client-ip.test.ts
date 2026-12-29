import { describe, expect, it } from 'vitest';
import type { Request } from 'express';
import { clientIp } from '../src/core/http';

const req = (headers: Record<string, string>) => ({ ip: '10.0.0.1', headers }) as unknown as Request;

describe('the visitor address used for login limits', () => {
  it('ignores the header when no hosting service is set, because a visitor can write it', () => {
    expect(clientIp(req({ 'x-real-ip': '203.0.113.9' }), null)).toBe('10.0.0.1');
  });
  it('uses the header of the hosting service', () => {
    expect(clientIp(req({ 'x-real-ip': '203.0.113.9' }), 'x-real-ip')).toBe('203.0.113.9');
  });
  it('falls back to the connection when the header is missing', () => {
    expect(clientIp(req({}), 'x-real-ip')).toBe('10.0.0.1');
  });
});
