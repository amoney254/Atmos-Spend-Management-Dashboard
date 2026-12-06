/** Launch surface policy, not authorization. Existing auth, RLS and action checks still apply. */
export const LAUNCH_FEATURES = { flexPay: false, agents: false } as const;
export const DEFERRED_ROUTES = ["/credit", "/agents", "/properties", "/card/analytics", "/card/rewards"] as const;

/** Shared by navigation, search and dynamic links. Match path boundaries, ignoring query/hash. */
export function isLaunchHref(href: string): boolean {
  const path = href.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return !DEFERRED_ROUTES.some((route) => path === route || path.startsWith(`${route}/`));
}
