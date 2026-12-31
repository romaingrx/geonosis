-- The newest map of each product. Git keeps the older ones, and the history names their commits.
create table map (
    product text primary key check (product <> ''),
    commit text not null check (commit ~ '^([0-9a-f]{40}|[0-9a-f]{64})$'),
    -- `MapShape` in the crate api.
    shape jsonb not null check (jsonb_typeof(shape) = 'object'),
    saved_at timestamptz not null default clock_timestamp()
);
