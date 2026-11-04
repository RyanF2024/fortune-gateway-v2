import { createFileRoute } from '@tanstack/react-router';
import { EnterpriseAgreements } from '@/components/gateway/EnterpriseAgreements';
import { pageMeta } from '@/lib/seo';

export const Route = createFileRoute('/_authenticated/app/admin/enterprise')({
  staticData: { sitemap: false },
  head: () => ({ meta: pageMeta({ title: 'Enterprise agreements — FORTUNE//GATEWAY',
    description: 'Customer contract terms, recorded service targets and annual invoice administration.', noindex: true }) }),
  component: EnterpriseAgreements,
});