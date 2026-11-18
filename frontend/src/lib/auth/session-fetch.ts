let refreshRequest: Promise<boolean> | null = null;
export async function refreshSession(): Promise<boolean> {
  if (!refreshRequest) refreshRequest = fetch("/api/auth/refresh", {method: "POST", cache: "no-store"})
    .then(response => response.ok).catch(() => false).finally(() => { refreshRequest = null; });
  return refreshRequest;
}
export async function sessionFetch(input: string, init?: RequestInit): Promise<Response> {
  let response = await fetch(input, init);
  if (response.status === 401 && !input.startsWith("/api/auth/") && await refreshSession()) {
    response = await fetch(input, init);
  }
  return response;
}
