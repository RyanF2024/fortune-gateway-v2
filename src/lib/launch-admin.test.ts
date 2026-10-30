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
});