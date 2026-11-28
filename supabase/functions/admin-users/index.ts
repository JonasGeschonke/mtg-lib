// Entry point for the admin-users Edge Function.
//
// POST { action: "list" | "create" | "reset-password" | "set-disabled", ... } with an
// Administrator's Supabase access token; see handler.ts. Deploy with
// `bunx supabase functions deploy admin-users` (JWT verification is on by default, and the
// handler verifies the caller's Administrator role again).

import { createAdminUsersHandler } from './handler.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
if (supabaseUrl === '' || serviceRoleKey === '') {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set for the function');
}

Deno.serve(
  createAdminUsersHandler({
    supabaseUrl,
    serviceRoleKey,
  }),
);
