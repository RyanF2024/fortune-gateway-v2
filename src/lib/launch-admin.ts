import { z } from 'zod';

export const invoiceSchema = z.object({
  id: z.string(), organization_id: z.string(), organization_name: z.string(), kind: z.string(),
  status: z.string(), overdue: z.boolean().nullable(), total_usd: z.coerce.number(),
  due_at: z.string().nullable(), paid_at: z.string().nullable(), payment_reference: z.string().nullable(),
  period_start: z.string(), period_end: z.string(), created_at: z.string(),
});
export const billingOverviewSchema = z.object({
  organisations: z.array(z.object({ id: z.string(), name: z.string(), plan: z.string(), billing_mode: z.string(),
    org_status: z.string(), subscription_status: z.string().nullable(), last_paid_at: z.string().nullable(),
    outstanding_usd: z.coerce.number(), overdue_usd: z.coerce.number(), has_agreement: z.boolean(),
    type: z.string().optional(), period_end: z.string().nullable().optional(),
  })), invoices: z.array(invoiceSchema),
});
export function billingTotals(data: z.infer<typeof billingOverviewSchema>) {
  return { paidWorkspaces: data.organisations.filter(o => o.last_paid_at !== null).length,
    paid: data.invoices.filter(i => i.status === 'PAID').reduce((n, i) => n + i.total_usd, 0),
    overdue: data.organisations.reduce((n, o) => n + o.overdue_usd, 0),
    outstanding: data.organisations.reduce((n, o) => n + o.outstanding_usd, 0) };
}
export type BillingOverview = z.infer<typeof billingOverviewSchema>;