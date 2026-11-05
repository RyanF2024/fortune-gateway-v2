import { createFileRoute } from '@tanstack/react-router';
import { WorkspaceInvitations } from '@/components/gateway/WorkspaceInvitations';
import { pageMeta } from '@/lib/seo';

export const Route = createFileRoute('/_authenticated/app/admin/partners')({
  staticData: { sitemap: false },
  head: () => ({ meta: pageMeta({ title: 'Partner invitations — FORTUNE//GATEWAY', description: 'Invite-only workspace access and partner governance progress.', noindex: true }) }),
  component: Partners,
});
function Partners() {
  return <section className="min-w-0 space-y-6"><h1 className="text-xl font-semibold">Partner invitations</h1><WorkspaceInvitations /></section>;
}
