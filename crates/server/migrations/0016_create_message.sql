-- What a person wrote to an agent at work. The next run of the same job reads what this one
-- did not.
create table message (
    -- The page chooses it, so a message that is sent twice is one row.
    id uuid primary key,
    seq bigint generated always as identity unique,
    run_id uuid not null references run,
    text text not null check (text <> ''),
    written_by uuid not null references person,
    written_at timestamptz not null default now(),
    read_by uuid references run,
    read_at timestamptz,
    constraint a_reader_has_a_time check (num_nonnulls(read_by, read_at) in (0, 2))
);

create index messages_to_a_run on message (run_id);
create index messages_read_by_a_run on message (read_by);

create trigger a_message_is_final
    before update of id, seq, run_id, text, written_by, written_at or delete
    on message for each row execute function refuse_change();
create trigger a_read_message_is_final before update on message
    for each row when (old.read_at is not null) execute function refuse_change();
create trigger messages_are_final before truncate on message
    for each statement execute function refuse_change();
