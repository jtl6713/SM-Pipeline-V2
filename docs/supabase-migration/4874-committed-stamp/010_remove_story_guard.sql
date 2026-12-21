begin;
do $$begin if not exists(select 1 from public.platform_outputs where output_number=13619 and output_status='Ready for Review' and do_not_publish) then raise exception 'review hold not confirmed'; end if;end $$;
drop trigger guard_4874_story_harvest on public.platform_outputs;
drop function public.guard_4874_story_harvest();
commit;
