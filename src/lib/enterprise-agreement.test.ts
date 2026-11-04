import { describe, expect, it } from 'vitest';
import { annualInvoiceExists, enterpriseAgreementInput } from './enterprise-agreement';

const contract = {
  _org: '00000000-0000-4000-8000-000000000001', _annual: 12000, _fee: 0.075,
  _terms: 30, _start: '2026-11-04', _end: '2027-11-04', _availability: 99.5,
  _p95: 10000, _error_rate: 2, _rate_limit: 600, _region: 'eu-west', _notes: '',
};
describe('existing enterprise contract boundaries', () => {
  it('preserves the negotiated fee without applying a plan default', () => {
    expect(enterpriseAgreementInput.parse(contract)._fee).toBe(0.075);
  });
  it('requires the end after the start', () => {
    expect(enterpriseAgreementInput.safeParse({ ...contract, _end: contract._start }).success).toBe(false);
  });
  it('rejects a negative annual invoice amount', () => {
    expect(enterpriseAgreementInput.safeParse({ ...contract, _annual: -1 }).success).toBe(false);
  });
  it('bounds payment terms to the existing 120-day maximum', () => {
    expect(enterpriseAgreementInput.safeParse({ ...contract, _terms: 121 }).success).toBe(false);
  });
  it('detects a non-void annual invoice for the exact workspace and term only', () => {
    const invoice = { organization_id: contract._org, kind: 'ANNUAL', status: 'OPEN', period_start: '2026-11-04T00:00:00+00:00' };
    expect(annualInvoiceExists([invoice], contract._org, contract._start)).toBe(true);
    expect(annualInvoiceExists([{ ...invoice, status: 'VOID' }], contract._org, contract._start)).toBe(false);
    expect(annualInvoiceExists([invoice], 'other', contract._start)).toBe(false);
    expect(annualInvoiceExists([invoice], contract._org, '2027-11-04')).toBe(false);
  });
});