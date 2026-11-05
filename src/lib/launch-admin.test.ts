import { describe, it, expect } from 'vitest';
import { billingTotals } from './launch-admin';
describe('canonical admin billing totals', () => {
  it('counts paid workspaces only from recorded payments, not active plans', () => {
    const result = billingTotals({ organisations: [{ id:'a', name:'A',plan:'PRO',billing_mode:'FREE',org_status:'ACTIVE',subscription_status:'ACTIVE',last_paid_at:null,outstanding_usd:20,overdue_usd:5,has_agreement:false }], invoices:[] });
    expect(result).toEqual({paidWorkspaces:0,paid:0,outstanding:20,overdue:5});
  });
  it('excludes drafts and open invoices from paid spend', () => {
    const base = {id:'x',organization_id:'a',organization_name:'A',kind:'MONTHLY',overdue:false,total_usd:25,due_at:null,paid_at:null,payment_reference:null,period_start:'',period_end:'',created_at:''};
    expect(billingTotals({organisations:[],invoices:[{...base,status:'PAID'},{...base,status:'DRAFT'},{...base,status:'OPEN'}]}).paid).toBe(25);
  });
  it('keeps overdue and outstanding amounts separate across workspaces', () => {
    const base = {id:'a',name:'A',plan:'PRO',billing_mode:'SUBSCRIPTION',org_status:'ACTIVE',subscription_status:'ACTIVE',last_paid_at:null,has_agreement:false};
    const result = billingTotals({organisations:[{...base,outstanding_usd:120,overdue_usd:40},{...base,id:'b',last_paid_at:'2026-11-05T10:30:00Z',outstanding_usd:30,overdue_usd:0}],invoices:[]});
    expect(result.outstanding).toBe(150);
    expect(result.overdue).toBe(40);
    expect(result.paidWorkspaces).toBe(1);
  });
});