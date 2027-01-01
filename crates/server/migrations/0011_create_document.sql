-- One more kind of text that people edit is one more value.
create type document_kind as enum ('goal');

-- A text that people edit. What it is for points to it, or has the same id.
create table document (
    id uuid primary key default uuidv7(),
    kind document_kind not null,
    product text not null check (product <> ''),
    -- The newest one. Whoever saves says which one they read, so that nobody overwrites a
    -- version that they did not see.
    version integer not null default 1,
    unique (id, kind, product)
);

-- A person approved some of them, so all are kept.
create table document_version (
    document_id uuid not null references document,
    number integer not null check (number > 0),
    -- `Content::Saved` of its kind.
    content jsonb not null check (jsonb_typeof(content) = 'object'),
    saved_by uuid not null references person,
    saved_at timestamptz not null default now(),
    primary key (document_id, number),
    -- Null for the first one.
    previous integer generated always as (nullif(number, 1) - 1) stored,
    constraint a_version_follows_the_last_one
        foreign key (document_id, previous) references document_version (document_id, number)
);

lock table goal, goal_edit in access exclusive mode;

insert into document (id, kind, product, version)
select id, 'goal', product, edit from goal;

-- The history knows who saved each one, and when. An app saves for a person. An edit that
-- is not in the history leaves a gap, and a key below refuses it.
insert into document_version (document_id, number, content, saved_by, saved_at)
select
    goal_id,
    goal_edit.edit,
    jsonb_build_object(
        'outcome', outcome, 'why', why, 'horizon', horizon, 'interface', interface,
        'criteria', criteria
    ),
    case event.actor_kind when 'person' then event.actor_id else event.person_id end,
    event.time
from goal_edit
join goal on goal.id = goal_id
join event on source = 'geonosis' and subject = 'goal/' || goal.number and event.product = goal.product
    and case goal_edit.edit
        when 1 then type = 'goal.created'
        else type = 'goal.edited' and data #>> '{edit,to}' = goal_edit.edit::text
    end
order by goal_id, goal_edit.edit;

alter table document add constraint a_document_has_its_version
    foreign key (id, version) references document_version (document_id, number);

create trigger versions_only_rise before update of version on document
    for each row when (new.version <> old.version + 1) execute function refuse_change();

create trigger a_version_is_final before update or delete or truncate on document_version
    for each statement execute function refuse_change();

-- For a query about something else that needs the words of a version.
create function content_of(document uuid, version integer) returns jsonb
language sql stable
return (select content from document_version where document_id = document and number = version);

-- A comment on a criterion names the version of the goal. Renaming a column keeps its
-- triggers and its checks.
alter table comment drop constraint comment_goal_id_goal_edit_fkey;
alter table comment rename column goal_edit to goal_version;
alter table comment rename constraint an_edit_has_its_goal to a_version_has_its_goal;
alter table comment add foreign key (goal_id, goal_version)
    references document_version (document_id, number);

drop trigger edits_only_rise on goal;

alter table goal
    drop constraint a_goal_has_words,
    drop column edit,
    alter column id drop default,
    add column kind document_kind not null generated always as ('goal') stored,
    add constraint a_goal_is_a_document
        foreign key (id, kind, product) references document (id, kind, product);

drop table goal_edit;
drop type horizon;
