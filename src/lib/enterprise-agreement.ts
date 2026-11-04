import { z } from 'zod';

export const enterpriseAgreementInput = z.object({
  _org: z.string().uuid(),
  _annual: z.number().finite().min(0),
  _fee: z.number().finite().min(0).max(1),
  _terms: z.number().int().min(0).max(120),
  _start: z.string().date(),
  _end: z.string().date(),
  _availability: z.number().finite().gt(0).max(100),
  _p95: z.number().int().positive(),
  _error_rate: z.number().finite().min(0).max(100),
  _rate_limit: z.number().int().min(1).max(100000),
  _region: z.string().trim().min(1).max(100),
  _notes: z.string().max(4000),
}).refine(value => value._end > value._start, {
  path: ['_end'], message: 'Contract end must be after its start.',
});

export function annualInvoiceExists(
  invoices: Array<{ organization_id: string; kind: string; status: string; period_start: string }>,
  organizationId: string,
  termStart: string,
) {
  return invoices.some(invoice => invoice.organization_id === organizationId &&
    invoice.kind === 'ANNUAL' && invoice.status !== 'VOID' &&
    invoice.period_start.slice(0, 10) === termStart);
}