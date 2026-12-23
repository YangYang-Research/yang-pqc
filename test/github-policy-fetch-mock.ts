export const MOCK_UPSTREAM_SHA = "deadbeef00000000000000000000000000000000";

export function installMockGithubPolicyFetch(
  handlers: (url: string) => Response | undefined,
): () => void {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/repos/") && url.includes("/commits/")) {
      return new Response(JSON.stringify({ sha: MOCK_UPSTREAM_SHA }), { status: 200 });
    }
    const fromHandler = handlers(url);
    if (fromHandler) return fromHandler;
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = originalFetch;
  };
}