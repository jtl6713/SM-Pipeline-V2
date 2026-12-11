-- Hermetic integration fixture; run only against a fresh disposable database.
CREATE TABLE public.platform_outputs (
 id integer PRIMARY KEY, platform text, output_status text, publish_status text,
 tiktok_draft_status text, published_at timestamptz, platform_post_url text,
 platform_publish_response jsonb, error_messages jsonb
);
\ir ../apps/studio-api/migrations/20261210_tiktok_inbox_publication_guard_3096.sql
INSERT INTO public.platform_outputs VALUES
 (1,'TikTok','Approved for Publishing','Manual Publish Required','Draft Delivered — Manual Action Required',NULL,NULL,
 '{"status":"SEND_TO_USER_INBOX","user_completed_post":false,"publicly_available_post_ids":[]}'::jsonb,'{}'),
 (2,'TikTok','Approved for Publishing','Manual Publish Required','Draft Delivered — Manual Action Required',NULL,NULL,
 '{"status":"SEND_TO_USER_INBOX","user_completed_post":false,"publicly_available_post_ids":[]}'::jsonb,'{}'),
 (3,'Instagram','Approved for Publishing','Ready to Publish',NULL,NULL,NULL,'{}','{}');
DO $test$
BEGIN
  BEGIN
    UPDATE public.platform_outputs SET output_status='Published',publish_status='Published',published_at=now() WHERE id=1;
    RAISE EXCEPTION 'false publication accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE public.platform_outputs SET published_at=now(),platform_publish_response='{}' WHERE id=1;
    RAISE EXCEPTION 'receipt erasure plus false timestamp accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE public.platform_outputs SET tiktok_draft_status='Published' WHERE id=1;
    RAISE EXCEPTION 'false draft-only publication accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE public.platform_outputs SET publish_status='Published',platform_post_url='https://tiktok.com.evil.invalid/t/123',error_messages='{"Manual_Completion_Status":"Completed","Manual_Completion_At":"2026-12-10T12:00:00Z","TikTok_Manual_Posted_At":"2026-12-10T12:00:00Z","Manual_Published_URL":"https://tiktok.com.evil.invalid/t/123"}' WHERE id=1;
    RAISE EXCEPTION 'off-platform manual URL accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  UPDATE public.platform_outputs SET error_messages='{"Manual_Completion_Status":"Required"}' WHERE id=1;
  UPDATE public.platform_outputs SET output_status='Published',publish_status='Published',tiktok_draft_status='Published',published_at=now(),platform_post_url='https://www.tiktok.com/t/Z123/',error_messages='{"Manual_Completion_Status":"Completed","Manual_Completion_At":"2026-12-10T12:00:00Z","TikTok_Manual_Posted_At":"2026-12-10T12:00:00Z","Manual_Published_URL":"https://www.tiktok.com/t/Z123/"}' WHERE id=1;
  UPDATE public.platform_outputs SET output_status='Published',publish_status='Published',published_at=now(),platform_publish_response='{"status":"PUBLISH_COMPLETE","user_completed_post":true,"publicly_available_post_ids":["123"]}' WHERE id=2;
  UPDATE public.platform_outputs SET output_status='Published',publish_status='Published',published_at=now() WHERE id=3;
  IF (SELECT count(*) FROM public.platform_outputs WHERE output_status='Published') <> 3 THEN RAISE EXCEPTION 'valid completion paths failed'; END IF;
END $test$;
