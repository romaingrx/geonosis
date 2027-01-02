-- Postgres refuses a new value of an enum in the transaction that adds it.
alter table run
    drop constraint a_pass_leaves_its_output,
    add constraint a_pass_leaves_its_output check (
        (output is not null) = (
            outcome is not distinct from 'passed'
            and job in ('write_checks', 'build', 'check', 'compare', 'combine')
        )
    );
