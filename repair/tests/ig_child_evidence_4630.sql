-- Standalone regression after migration. No production slide writes.
begin;
create temp table fixture4630(id uuid,airtable_record_id text,current_order int,deleted_from_carousel boolean,fields jsonb,ig_child_container_id text) on commit drop;
create trigger test4630 before insert or update or delete on fixture4630 for each row execute function ig_evidence_4630.capture();
do $test$
declare
 u uuid:=gen_random_uuid(); c text:='178900000001'; f jsonb:=jsonb_build_object(
 'Platform Output',jsonb_build_array('rec12345678901234'),'PO_Output_ID',jsonb_build_array(9318),
 'Final Image URL','https://media.chicagoshining.com/a.jpg','IG_Public_Asset_URL','https://media.chicagoshining.com/a.jpg',
 'IG_Child_Container_ID',c,'IG_Child_Container_Response_JSON',jsonb_build_object('id',c)::text,
 'IG_Child_Container_Status','IN_PROGRESS','IG_Child_Container_Attempt_Count',1,
 'IG_Child_Container_Created_At',to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'));
 delta jsonb;
begin
 insert into fixture4630 values(u,'rec12345678901235',1,false,'{}',null);
 if exists(select 1 from ig_evidence_4630.receipts where slide_uuid=u) then raise exception 'idle write';end if;
 update fixture4630 set fields=f,ig_child_container_id=c;
 update fixture4630 set ig_child_container_id=null;
 if (select ig_child_container_id from fixture4630) is distinct from c then raise exception 'direct';end if;
 update fixture4630 set fields=f-'IG_Child_Container_ID';
 if (select fields->>'IG_Child_Container_ID' from fixture4630) is distinct from c then raise exception 'mirror';end if;
 foreach delta in array array[
 '{"IG_Child_Container_Status":"EXPIRED"}'::jsonb,'{"IG_Child_Container_Attempt_Count":2}',
 '{"IG_Child_Container_Response_JSON":"bad"}','{"IG_Child_Container_Response_JSON":{"error":{"code":100}}}',
 '{"IG_Public_Asset_URL":"changed"}','{"PO_Output_ID":[123]}','{"IG_Child_Container_ID":"99999999"}',
 '{"IG_Child_Container_Created_At":"2020-01-01T00:00:00Z"}'
 ] loop
   update fixture4630 set fields=f,ig_child_container_id=c;
   update fixture4630 set fields=f||delta,ig_child_container_id=null;
   if exists(select 1 from fixture4630 where ig_child_container_id is not null) then raise exception 'unsafe restore';end if;
 end loop;
 update fixture4630 set fields=f,ig_child_container_id=c;
 update fixture4630 set fields='{}',ig_child_container_id=null;
 delete from fixture4630;
 if (select count(*) from ig_evidence_4630.receipts where slide_uuid=u and child_id=c and mirrored_id=c and response_id=c)<>1
 or not exists(select 1 from ig_evidence_4630.receipts where slide_uuid=u and error_code='100') then raise exception 'retention';end if;
end $test$;
rollback;