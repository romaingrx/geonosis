alter table decision
    -- A run asked it, not core.
    add column from_run boolean not null default false,
    add constraint a_run_asks_about_its_issue check (
        not from_run or (subject = 'question' and num_nonnulls(issue_id, run_id) = 2)
    );

drop index one_open_question_for_each_person;
create unique index one_open_question_for_each_person
    on decision (asked_id, product, subject, md5(version), issue_id, goal_id, run_id) nulls not distinct
    where answer is null and not from_run;
create unique index a_run_asks_the_same_once on decision (run_id, md5(question)) where from_run;
