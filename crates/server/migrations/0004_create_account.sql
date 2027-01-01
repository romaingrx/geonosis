create type system as enum ('github');

-- Who a person is in other systems.
create table account (
    system system not null,
    -- The one that never changes there. A login can change, so it is not here.
    id text not null check (id <> ''),
    person_id uuid not null references person,
    primary key (system, id),
    constraint one_account_in_each_system unique (person_id, system)
);
