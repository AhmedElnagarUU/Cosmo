import { describe, expect, it } from 'vitest';
import { passwordProblem } from './password';

describe('passwordProblem (C-108)', () => {
  it('asks for 8 characters, with letters and numbers', () => {
    expect(passwordProblem('abc123')).toBe('password_too_short');
    for (const p of ['12345678', 'onlyletters', '٠١٢٣٤٥٦٧', '!!!!!!!!']) expect(passwordProblem(p), p).toBe('password_needs_mix');
  });

  it('refuses the passwords that people guess first', () => {
    const easy = [
      'password1', 'P@ssw0rd123', 'Password2026!', 'qwerty123', '1q2w3e4r', 'abcd1234', 'a1234567', '12345678a', 'aaaaaaa1', '1111111a',
      'Ahmed2024', 'mohamed123', 'pharmacy1', 'cosmo2026', 'admin1234', 'ahmedahmed1', 'Demo12345', 'محمد١٢٣٤', 'احمد2024', 'باسورد١٢٣',
    ];
    for (const p of easy) expect(passwordProblem(p), p).toBe('password_too_easy');
  });

  it("refuses the person's own phone number and wholesaler code", () => {
    const own = ['01012345678', 'nile-store'];
    for (const p of ['a01012345678', 'my+201012345678', 'x٠١٠١٢٣٤٥٦٧٨', 'Nile-Store1', 'nilestore2026']) expect(passwordProblem(p, own), p).toBe('password_too_easy');
    expect(passwordProblem('nile-store-blue-7', own)).toBeNull();
  });

  it('accepts a password that is hard to guess, in any language', () => {
    for (const p of ['Blue-Tram-77', 'kahwa sada 3 marat', 'x7Kp2mQ9', 'قهوة-سادة-٣', 'a-good-password-1']) expect(passwordProblem(p), p).toBeNull();
  });
});
