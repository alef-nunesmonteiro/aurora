/**
 * Settings the API can't run without. Started without the repo's .env (say,
 * from the wrong folder), it would come up anyway and refuse every sign-in
 * with "Invalid origin"; naming what's missing and stopping is clearer.
 */
export function findMissingEnv(
  env: Record<string, string | undefined>,
): string[] {
  const missing: string[] = [];
  if (!env.NEXT_PUBLIC_BASE_URL && !env.BETTER_AUTH_URL)
    missing.push("NEXT_PUBLIC_BASE_URL (or BETTER_AUTH_URL)");
  if (!env.BETTER_AUTH_SECRET) missing.push("BETTER_AUTH_SECRET");
  return missing;
}
