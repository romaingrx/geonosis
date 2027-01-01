create type system as enum ('github');

create table account (
    system system not null,
    -- Never changes there, unlike a login.
    id text not null check (id <> ''),
    person_id uuid not null references person,
    primary key (system, id),
    constraint one_account_in_each_system unique (person_id, system)
);
