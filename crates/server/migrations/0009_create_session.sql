create table session (
    -- Only a hash, so that a copy of the database signs nobody in.
    token_hash bytea primary key,
    person_id uuid not null references person,
    used_at timestamptz not null default now(),
    constraint a_hash_of_sha256 check (octet_length(token_hash) = 32)
);
