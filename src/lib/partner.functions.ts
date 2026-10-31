import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export const invitePartner = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ email: z.string().email().max(255), workspace: z.string().trim().min(2).max(80) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: admin, error: roleError } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
    if (roleError || !admin) throw new Error('Administrator access required.');
    // Generated RPC arguments omit SQL nullability; this function explicitly accepts a null existing organisation.
    const args = {
      _email: data.email, _org: null, _new_org_name: data.workspace, _role: 'ORG_OWNER', _note: 'Design partner invitation',
    };
    const { data: id, error } = await context.supabase.rpc('admin_create_invitation', args as unknown as { _email: string; _org: string; _new_org_name: string; _role: 'ORG_OWNER'; _note: string });
    if (error || !id) throw new Error(error?.message ?? 'Invitation could not be created.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const redirectTo = `https://fortune-gateway-app.lovable.app/invite?id=${id}`;
    let { error: delivery } = await supabaseAdmin.auth.admin.inviteUserByEmail(data.email, { redirectTo });
    if (delivery?.code === 'email_exists' || delivery?.code === 'user_already_exists') {
      const result = await supabaseAdmin.auth.signInWithOtp({ email: data.email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } });
      delivery = result.error;
    }
    if (delivery) {
      // Keep the canonical pending invitation for an existing account, but never claim an email was sent.
      return { id, sent: false, message: delivery.message, url: redirectTo };
    }
    return { id, sent: true, message: 'Invitation email sent.', url: redirectTo };
  });