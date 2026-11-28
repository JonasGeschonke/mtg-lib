// Minimal Deno globals for the Edge Functions.
//
// Edge Functions run on Deno, which tsc does not know about. This declares only the APIs these
// functions call, so `bun run typecheck` covers them without pulling in the Deno toolchain.

declare namespace Deno {
  function serve(handler: (request: Request) => Response | Promise<Response>): void;

  namespace env {
    function get(key: string): string | undefined;
  }
}
