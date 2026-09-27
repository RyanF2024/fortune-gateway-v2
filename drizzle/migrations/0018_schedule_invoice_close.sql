CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('close-due-invoices', '5 0 1 * *', $$select public.close_due_invoices(null)$$);