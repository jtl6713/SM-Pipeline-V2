-- #3096 / #2128: inbox delivery is not public publication.
-- Reject the specific class of false-terminal writes at canonical persistence.
-- Existing manual completion must write its URL and receipt atomically.
BEGIN;
CREATE OR REPLACE FUNCTION public.guard_tiktok_inbox_publication_3096()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $guard$
DECLARE
  receipt jsonb := COALESCE(NEW.platform_publish_response, '{}'::jsonb);
  prior_receipt jsonb := '{}'::jsonb;
  bag jsonb := COALESCE(NEW.error_messages, '{}'::jsonb);
  manual_verified boolean;
  provider_verified boolean;
  inbox_only boolean;
BEGIN
  IF NEW.platform IS DISTINCT FROM 'TikTok' THEN RETURN NEW; END IF;
  IF NOT (COALESCE(NEW.output_status='Published',false)
       OR COALESCE(NEW.publish_status='Published',false)
       OR COALESCE(NEW.tiktok_draft_status='Published',false)
       OR NEW.published_at IS NOT NULL) THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' THEN
    prior_receipt := COALESCE(OLD.platform_publish_response, '{}'::jsonb);
  END IF;
  inbox_only := (COALESCE(receipt->>'status','')='SEND_TO_USER_INBOX'
      AND COALESCE(receipt->>'user_completed_post','false')='false')
    OR (COALESCE(prior_receipt->>'status','')='SEND_TO_USER_INBOX'
      AND COALESCE(prior_receipt->>'user_completed_post','false')='false');
  IF NOT inbox_only THEN RETURN NEW; END IF;
  manual_verified := COALESCE(bag->>'Manual_Completion_Status','')='Completed'
    AND NULLIF(bag->>'Manual_Completion_At','') IS NOT NULL
    AND NULLIF(bag->>'TikTok_Manual_Posted_At','') IS NOT NULL
    AND COALESCE(NEW.platform_post_url,'') ~* '^https://(www\.|vm\.|vt\.)?tiktok\.com/[^[:space:]]+$'
    AND COALESCE(bag->>'Manual_Published_URL','')=NEW.platform_post_url;
  provider_verified := COALESCE(receipt->>'status','')='PUBLISH_COMPLETE'
    AND (COALESCE(receipt->>'user_completed_post','false')='true'
      OR CASE WHEN jsonb_typeof(receipt->'publicly_available_post_ids')='array'
        THEN jsonb_array_length(receipt->'publicly_available_post_ids')>0 ELSE false END);
  IF NOT (COALESCE(manual_verified,false) OR COALESCE(provider_verified,false)) THEN
    RAISE EXCEPTION 'TikTok inbox draft is not a verified publication (3096)'
      USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $guard$;
DROP TRIGGER IF EXISTS guard_tiktok_inbox_publication_3096 ON public.platform_outputs;
CREATE TRIGGER guard_tiktok_inbox_publication_3096
BEFORE INSERT OR UPDATE OF output_status,publish_status,tiktok_draft_status,published_at,platform_post_url,platform_publish_response,error_messages
ON public.platform_outputs FOR EACH ROW EXECUTE FUNCTION public.guard_tiktok_inbox_publication_3096();
COMMIT;
