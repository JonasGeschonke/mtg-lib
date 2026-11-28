// Entry point for the scryfall-printing Edge Function.
//
// POST/GET { set, collector_number, lang? } with a Supabase access token; see handler.ts.
// Deploy with `bunx supabase functions deploy scryfall-printing` (JWT verification is on by
// default, and the handler verifies the token again).

import { createPrintingHandler } from './handler.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
if (supabaseUrl === '' || serviceRoleKey === '') {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set for the function');
}

Deno.serve(
  createPrintingHandler({
    supabaseUrl,
    serviceRoleKey,
    userAgent: Deno.env.get('SCRYFALL_USER_AGENT') ?? undefined,
  }),
);
