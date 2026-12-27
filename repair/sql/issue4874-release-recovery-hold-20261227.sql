-- #4874: one-time release of the generic recovery hold from 79 fixed outputs.
-- Run only after the owner approves. It approves, schedules and publishes nothing:
-- automatic publishing stays off and every output still needs Factory approval.
-- Left out on purpose: 11837 (Ready to Publish with a date) and 13304 (already approved),
-- and 13386 and 13387 (marked ready for review, but their slides were never built).
-- An output that changed, has an unsettled render claim, or has any other hold is skipped and
-- reported, never forced. Safe to run again: released outputs no longer match.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
WITH target(output_number,record_id) AS (VALUES
  (11829,'rec29grgUgbqoPbBh'), (11832,'recoubPvTgfqQToc2'), (11833,'rec9xjsJsX9kJ3JDB'), (11834,'rec2AQKlqz09m6KTS'),
  (11835,'recNyIHEZTnAZHV09'), (11836,'recB8wpCdmIEBFULh'), (11909,'recoo8bWtLko8elOf'), (12002,'rec4wxLKQ0VtZjAo5'),
  (12004,'rec9OpzooM8plOWAg'), (12808,'reczumL9DF4FVAm6M'), (12894,'recbR5zBN8nFH9krS'), (12912,'recJVaSJOGZcChcWZ'),
  (12913,'recRJvjw63fNbORmx'), (12914,'reccOjCWkb23BvV8K'), (12916,'reczFcZsjTQMOnbci'), (12919,'recWyeFL0RMi9cu1U'),
  (12921,'recyhJOvyunoiQdT5'), (12922,'rec6N7VG0ILrE6Gxh'), (12931,'recioLVn78iM4TKCn'), (12934,'reczTusXlEUaE8Bei'),
  (12935,'recF87Fxatt4hOTsE'), (12938,'recVpLMX9oGO2iDA8'), (12943,'rec0aLm2zob5FBaME'), (12950,'reco09MwUbzCi3giz'),
  (12989,'recyktwUFemvpaeoG'), (12999,'recP085Ihpi2t85ZB'), (13001,'rec6CiwNQID6C3CQN'), (13002,'recv97VmBuJXg0WbD'),
  (13003,'recPvxLLSSTxglf0g'), (13005,'recguxT5UsZxHO4my'), (13007,'recHeZNMQfABGcj5a'), (13010,'rechGrfcR9Q8cgnoJ'),
  (13011,'recF4GxOVXtnq0DCi'), (13014,'rec16F11oS8Ah2JUD'), (13015,'recgdAbD0WSM8j3iS'), (13018,'rec2ExXIw4TyU36lv'),
  (13157,'recYHrFlqBPZMkYSo'), (13158,'recXEp2EleZrdFI9c'), (13159,'recOUKWAdFNB2ewxv'), (13165,'recsSWdzE4hAgRG6q'),
  (13166,'recc8XeZnseuBvgTX'), (13167,'recL5JuBBfhAyG9oa'), (13168,'rechLmkCw7XKTUfkP'), (13178,'rec5GrEGR8woe7IsK'),
  (13184,'recNyPcbSJCoxR6bS'), (13185,'recYD8Q6zxeCgxNIZ'), (13186,'recIy4iapYE4RluDL'), (13187,'recpG1CDeks14Hx1Z'),
  (13193,'recgddxFxwagtJIB8'), (13194,'recZ7h6cHPXGrVQ2Z'), (13195,'reczYAqby0YHR0t6n'), (13196,'recpusiGAcfWCl2Pv'),
  (13200,'recSNLhF3JPdTIYKL'), (13201,'receF59EIzPjnG4I7'), (13202,'recLFZSpZn34YtgFc'), (13203,'rec2xFR0Zh6fA2Ylx'),
  (13204,'recBHLBoHe9PDBtz5'), (13205,'recJF1feTPJ69YgAx'), (13248,'recusmFAo5Pm9pGaA'), (13384,'recmmG9vWA0mxUvGM'),
  (13385,'recSyNUnHCJPEDVJN'), (13388,'recmc3h9Xwg4xe77w'),
  (13389,'recqFvusvcdVIpEDz'), (13702,'recvgUu9Igo1kR8kp'), (13703,'rec1wu0QPIvMWGHzr'), (14430,'recSOjwTvGzE3zY2C'),
  (14431,'recoawToD3qvNGqzO'), (14436,'recNoWgUw7RuAIr30'), (14437,'reczf7WAUHUMqEzDy'), (14438,'recuGvehGGDJx9FbG'),
  (14439,'recPuPLfRuEBPvA8z'), (14440,'recMDrCmSBMkelwqC'), (14441,'recGEfAhfmmgksbz2'), (14454,'reccaNBPH93QyiUcN'),
  (14455,'recpoCvQSkapQaVFN'), (14456,'recC1Oc1fKH16aRsn'), (14457,'rec2G2oeHkiErc3h4'), (14458,'recKkQa537wro2tS2'),
  (14459,'recEX0mYGSL0Ipio7')
), eligible AS (
  SELECT p.id FROM public.platform_outputs p
  JOIN target t ON t.output_number=p.output_number AND t.record_id=p.airtable_record_id
  WHERE p.do_not_publish IS TRUE
    AND p.publish_hold_source='pipeline'
    AND p.publish_hold_reason='Recovery fanout requires separate safety verification before publishing.'
    AND coalesce(p.error_messages->>'Publish_Hold_Reason',p.publish_hold_reason)=p.publish_hold_reason
    AND p.output_status IN ('In Production','Ready for Review')
    -- A selected-photo render cannot be saved while held, so an attached one is
    -- finished work waiting on this release. Any other active render is skipped.
    AND (coalesce(p.render_status,'')<>'Rendering'
      OR p.error_messages->'Studio_Selected_Photo_Render_Claim'->>'state'='attached')
    AND coalesce(p.review_status,'') IN ('','Pending Review','Review Sent')
    AND p.publish_status='Not Ready'
    AND p.auto_publish_enabled IS FALSE
    AND p.production_approved_at IS NULL AND p.published_at IS NULL
    AND coalesce(p.platform_post_url,'')='' AND p.platform_publish_response IS NULL
    AND p.test_run_id IS NULL
    AND coalesce(p.error_messages->'Studio_R4_Render_Claim_4403'->>'state','settled')='settled'
    AND coalesce(p.error_messages->'Studio_Selected_Photo_Render_Claim'->>'state','')<>'claimed'
  FOR UPDATE OF p
), released AS (
  UPDATE public.platform_outputs p SET
    do_not_publish=false,
    publish_hold_reason=NULL,
    error_messages=p.error_messages-'Publish_Hold_Reason',
    auto_publish_enabled=false,
    publish_retry_eligible=false,
    publish_hold_release_actor='owner-approved-recovery-hold-release-4874',
    publish_hold_release_note='Owner approved removing the generic recovery hold. No approval, schedule or publication.',
    updated_at=now()
  FROM eligible e WHERE p.id=e.id
  RETURNING p.output_number
)
SELECT (SELECT count(*) FROM target) AS listed,
  (SELECT count(*) FROM released) AS released,
  (SELECT coalesce(json_agg(t.output_number ORDER BY t.output_number),'[]') FROM target t
    WHERE t.output_number NOT IN (SELECT output_number FROM released)) AS skipped;
COMMIT;
