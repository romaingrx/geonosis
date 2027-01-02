alter type job add value 'compare' before 'review';

-- The version of the goal that its agent got. Null without an agent, for work without a goal,
-- and for a run from before.
alter table run
    add column goal_id uuid,
    add column goal_version integer,
    add constraint a_run_got_a_version_of_its_goal check (
        (goal_id is null) = (goal_version is null)
    ),
    add constraint a_goal_version_exists
        foreign key (goal_id, goal_version)
        references document_version (document_id, number);
