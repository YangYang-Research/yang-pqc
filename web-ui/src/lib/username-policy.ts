export const USERNAME_MIN_LENGTH = 5;

export const USERNAME_POLICY_HINT = `At least ${USERNAME_MIN_LENGTH} characters.`;

export function validateUsername(username: string): string | null {
  const trimmed = username.trim();
  if (trimmed.length < USERNAME_MIN_LENGTH) {
    return `Username must be at least ${USERNAME_MIN_LENGTH} characters`;
  }
  return null;
}