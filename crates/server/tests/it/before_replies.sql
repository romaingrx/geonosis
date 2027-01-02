-- Takes migration 12 back, to run it on what the program saved.
alter table comment disable trigger a_comment_is_final;
update comment set about = jsonb_build_object(
    'kind', 'run_passage', 'run', about -> 'source' -> 'run', 'quote', about -> 'quote'
)
where about ->> 'kind' = 'passage';
alter table comment enable trigger a_comment_is_final;
drop trigger who_resolved_it_stays on comment;
alter table comment drop column resolved_by;
create trigger a_resolved_comment_is_final before update on comment
    for each row when (old.resolved_at is not null) execute function refuse_change();
drop table comment_reply;
