type CookieName = { name: string };

type CookieDeleter = {
  delete: (options: { name: string; path: string; secure: boolean }) => unknown;
};

/**
 * Deletes Auth.js session/CSRF/PKCE cookies with matching Path and Secure flags.
 * Browsers discard Set-Cookie deletions for `__Secure-` and `__Host-` cookies
 * unless `secure: true` and `path: "/"` are included.
 */
export function clearAuthJsCookies(sourceCookies: ReadonlyArray<CookieName>, targetCookies: CookieDeleter) {
  for (const { name } of sourceCookies) {
    if (name.includes("authjs")) {
      targetCookies.delete({
        name,
        path: "/",
        secure: name.startsWith("__Secure-") || name.startsWith("__Host-"),
      });
    }
  }
}
