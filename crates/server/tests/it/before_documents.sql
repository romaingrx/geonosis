-- Takes migration 10 back, to run it on what the program saved.
create type horizon as enum ('now', 'next', 'later');
create table goal_edit (
    goal_id uuid not null references goal,
    edit integer not null,
    outcome text not null,
    why text not null,
    horizon horizon not null,
    interface text not null,
    criteria jsonb not null,
    primary key (goal_id, edit)
);
insert into goal_edit
select document_id, number, content ->> 'outcome', content ->> 'why',
    (content ->> 'horizon')::horizon, content ->> 'interface', content -> 'criteria'
from document_version;
create trigger an_edit_is_final before update or delete or truncate on goal_edit
    for each statement execute function refuse_change();

alter table goal
    drop constraint a_goal_is_a_document,
    drop column kind,
    alter column id set default uuidv7(),
    add column edit integer not null default 1;
update goal set edit = version from document where document.id = goal.id;
alter table goal add constraint a_goal_has_words
    foreign key (id, edit) references goal_edit (goal_id, edit);
create trigger edits_only_rise before update of edit on goal
    for each row when (new.edit <> old.edit + 1) execute function refuse_change();

alter table comment drop constraint comment_goal_id_goal_version_fkey;
alter table comment rename column goal_version to goal_edit;
alter table comment rename constraint a_version_has_its_goal to an_edit_has_its_goal;
alter table comment add foreign key (goal_id, goal_edit) references goal_edit (goal_id, edit);

alter table event disable trigger the_history_is_final;
update event
set type = 'goal.edited', subject = 'goal/' || goal.number,
    data = jsonb_build_object('edit', data -> 'version')
from goal
where type = 'document.saved' and subject = 'document/' || goal.id;
alter table event enable trigger the_history_is_final;

drop function content_of;
drop table document, document_version;
drop type document_kind;
