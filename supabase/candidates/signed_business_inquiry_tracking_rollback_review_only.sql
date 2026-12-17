-- Remove new client entry points, not inquiries or existing status.
BEGIN;
DROP FUNCTION public.admin_set_signed_business_inquiry_status(uuid,timestamptz,text);
DROP FUNCTION public.admin_list_signed_business_inquiries(integer);
DROP FUNCTION public.my_business_inquiries();
COMMIT;
