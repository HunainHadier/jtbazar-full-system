import { describe, expect, it } from 'vitest';

// Dynamic import with a variable keeps the frontend module outside this
// project's tsc rootDir while Vitest resolves it through the configured alias.
const avatarUrlPath = '@frontend-avatar-url';

interface AvatarUrlModule {
  isSafeAvatarUrl: (value: unknown) => value is string;
}

async function loadAvatarUrl(): Promise<AvatarUrlModule> {
  return import(/* @vite-ignore */ avatarUrlPath) as Promise<AvatarUrlModule>;
}

describe('Customer avatar URL rendering guard', () => {
  it('allows Google profile photos and JTBazar file URLs', async () => {
    const { isSafeAvatarUrl } = await loadAvatarUrl();
    expect(isSafeAvatarUrl('https://lh3.googleusercontent.com/a/ACg8ocAvatar=s96-c')).toBe(true);
    expect(isSafeAvatarUrl('https://app.jtbazar.example/files/customer-avatars/user/photo.jpg')).toBe(true);
  });

  it('allows local blob previews used by the profile photo picker', async () => {
    const { isSafeAvatarUrl } = await loadAvatarUrl();
    expect(isSafeAvatarUrl('blob:https://app.jtbazar.example/9f1e2d')).toBe(true);
  });

  it('rejects unsafe or malformed image URLs', async () => {
    const { isSafeAvatarUrl } = await loadAvatarUrl();
    for (const value of [
      'javascript:alert(1)',
      'data:image/png;base64,iVBORw0KGgo=',
      'https://user:pass@lh3.googleusercontent.com/a/avatar',
      'https://lh3.googleusercontent.com/a/avatar\njavascript:alert(1)',
      'not-a-url',
      '',
      null,
      undefined,
    ]) {
      expect(isSafeAvatarUrl(value)).toBe(false);
    }
  });
});
