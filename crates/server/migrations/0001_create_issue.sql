create type issue_state as enum ('plan', 'build', 'prove', 'ship', 'closed');

create table issue (
    id uuid primary key default uuidv7(),
    number integer generated always as identity unique,
    title text not null,
    state issue_state not null
);
