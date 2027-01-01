-- See `Job::can_end_with` in the kernel.
alter table run
    drop constraint the_outcome_fits_the_job,
    add constraint the_outcome_fits_the_job check (
        outcome is distinct from 'wrong_check' or job = 'check'
    );
