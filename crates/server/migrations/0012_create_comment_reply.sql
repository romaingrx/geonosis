-- What people answer to a comment.
create table comment_reply (
    id uuid primary key default uuidv7(),
    comment_id uuid not null references comment,
    text text not null check (text <> ''),
    written_by uuid not null references person,
    written_at timestamptz not null default now()
);

create index replies_to_a_comment on comment_reply (comment_id);

-- An agent may have read it, and the history points to it.
create trigger a_reply_is_final before update or delete or truncate on comment_reply
    for each statement execute function refuse_change();

-- A person can open a comment again, and the history keeps each time.
drop trigger a_resolved_comment_is_final on comment;
alter table comment add column resolved_by uuid references person;
update comment set resolved_by = coalesce(event.person_id, event.actor_id)
from event
where event.subject = 'comment/' || comment.id and event.type = 'comment.resolved';
alter table comment add constraint who_resolved_it_is_named
    check (num_nonnulls(resolved_at, resolved_by) in (0, 2));
create trigger who_resolved_it_stays before update of resolved_at, resolved_by on comment
    for each row when (old.resolved_at is not null and new.resolved_at is not null)
    execute function refuse_change();

-- Words come from a source, and a run is only the first kind of it.
alter table comment disable trigger a_comment_is_final;
update comment set about = jsonb_build_object(
    'kind', 'passage',
    'source', jsonb_build_object('kind', 'run', 'run', about -> 'run'),
    'quote', about -> 'quote'
)
where about ->> 'kind' = 'run_passage';
alter table comment enable trigger a_comment_is_final;
