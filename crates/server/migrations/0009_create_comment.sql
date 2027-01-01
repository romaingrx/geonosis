-- What a person says about one part of an issue. Agents read it until somebody resolves it.
create table comment (
    id uuid primary key default uuidv7(),
    issue_id uuid not null references issue,
    -- `CommentPart` in the crate api.
    about jsonb not null check (jsonb_typeof(about) = 'object'),
    -- Where the words of a criterion are. Every other part holds its own.
    goal_id uuid,
    goal_edit integer,
    text text not null check (text <> ''),
    written_by uuid not null references person,
    written_at timestamptz not null default now(),
    -- The history names who resolved it.
    resolved_at timestamptz,
    foreign key (goal_id, goal_edit) references goal_edit (goal_id, edit),
    constraint an_edit_has_its_goal check (num_nonnulls(goal_id, goal_edit) in (0, 2)),
    constraint a_criterion_has_its_words check (
        (goal_id is not null) = (about #>> '{cover,kind}' is not distinct from 'criterion')
    )
);

create index comments_of_an_issue on comment (issue_id);

-- An agent may have read it, and the history points to it.
create trigger a_comment_is_final
    before update of id, issue_id, about, goal_id, goal_edit, text, written_by, written_at or delete
    on comment for each row execute function refuse_change();
create trigger a_resolved_comment_is_final before update on comment
    for each row when (old.resolved_at is not null) execute function refuse_change();
create trigger comments_are_final before truncate on comment
    for each statement execute function refuse_change();
