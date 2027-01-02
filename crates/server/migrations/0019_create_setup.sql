-- What the files of a product said, each time that core started with something new.
create table setup_version (
    product text not null check (product <> ''),
    number integer not null check (number > 0),
    -- `Setup`. Its shape can only grow.
    content jsonb not null check (jsonb_typeof(content) = 'object'),
    saved_at timestamptz not null default now(),
    primary key (product, number),
    -- Null for the first one.
    previous integer generated always as (nullif(number, 1) - 1) stored,
    constraint a_setup_follows_the_last_one
        foreign key (product, previous) references setup_version (product, number)
);

create trigger a_setup_is_final before update or delete or truncate on setup_version
    for each statement execute function refuse_change();

-- Where its agents come from. Null until the first run of one.
alter table issue
    add column setup_version integer,
    add constraint an_issue_has_a_saved_setup
        foreign key (product, setup_version) references setup_version (product, number);

-- An issue can move to a newer one, so each run keeps its own. Null without an agent of the
-- setup, and for a run from before.
alter table run
    add column setup_version integer,
    add constraint a_run_has_a_saved_setup
        foreign key (product, setup_version) references setup_version (product, number),
    add constraint only_an_agent_has_a_setup check (setup_version is null or harness is not null),
    drop column factory_version;
