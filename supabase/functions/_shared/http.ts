// Small HTTP types and helpers shared by the sync job and the Edge Functions.

// A deliberately narrow fetch signature so tests can inject a fake without matching every
// overload of the global fetch.
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
