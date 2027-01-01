-- A column that holds JSON names the type in Rust that is written there. Only the store
-- of its table reads and writes it.

-- For what the history holds or points to. The error names the trigger.
create function refuse_change() returns trigger
language plpgsql
as $$
begin
    raise exception '% on % is refused', tg_op, tg_table_name
        using errcode = 'integrity_constraint_violation', constraint = tg_name;
end
$$;

create type actor_kind as enum ('person', 'app');

-- Everybody who can do something here. Point to `person` or `app` where only one of them
-- will do, and nothing else can be saved there.
create table actor (
    id uuid primary key default uuidv7(),
    kind actor_kind not null,
    -- What others see. A person starts with their login, and the two can differ later.
    name text not null check (name <> ''),
    unique (id, kind)
);

create table person (
    id uuid primary key,
    kind actor_kind not null generated always as ('person') stored,
    -- The account that this person signs in with.
    login text not null check (login <> ''),
    -- An admin sees every product.
    is_admin boolean not null default false,
    foreign key (id, kind) references actor (id, kind)
);

-- Code hosts do not tell `ada` from `Ada`.
create unique index one_person_for_each_login on person (lower(login));

create type role as enum ('member', 'admin');

create table member (
    person_id uuid not null references person,
    product text not null check (product <> ''),
    primary key (person_id, product)
);

-- Null when this person may not know that the product exists.
create function role_in(who uuid, what text) returns role
language sql stable
return case
    when exists(select from person where id = who and is_admin) then 'admin'::role
    when exists(select from member where person_id = who and product = what) then 'member'::role
end;

-- A program that acts for itself or for a person. An agent is an app, and a run is one
-- piece of its work.
create table app (
    id uuid primary key,
    kind actor_kind not null generated always as ('app') stored,
    foreign key (id, kind) references actor (id, kind)
);

-- The apps that Geonosis brings: `AppId::CORE`, `FACTORY` and `GEO` in the kernel.
insert into actor (id, kind, name) values
    ('00000000-0000-0000-0000-000000000001', 'app', 'Geonosis'),
    ('00000000-0000-0000-0000-000000000002', 'app', 'Factory'),
    ('00000000-0000-0000-0000-000000000003', 'app', 'geo');
insert into app (id) select id from actor;

create type horizon as enum ('now', 'next', 'later');

create table goal (
    id uuid primary key default uuidv7(),
    number integer generated always as identity unique,
    product text not null check (product <> ''),
    owner_id uuid not null references person,
    -- The newest one. Whoever edits says which one they read, so that nobody overwrites an
    -- edit they did not see.
    edit integer not null default 1,
    unique (id, product)
);

-- The words of a goal after each edit. A person approved some of them, so all are kept.
create table goal_edit (
    goal_id uuid not null references goal,
    edit integer not null check (edit > 0),
    outcome text not null check (outcome <> ''),
    why text not null check (why <> ''),
    horizon horizon not null,
    -- What others can call or see. Hidden checks are written from it alone.
    interface text not null,
    -- `Vec<Criterion>` in the crate api.
    criteria jsonb not null check (jsonb_typeof(criteria) = 'array' and criteria <> '[]'),
    primary key (goal_id, edit)
);

alter table goal add constraint a_goal_has_words
    foreign key (id, edit) references goal_edit (goal_id, edit);

create trigger edits_only_rise before update of edit on goal
    for each row when (new.edit <> old.edit + 1) execute function refuse_change();

create trigger an_edit_is_final before update or delete or truncate on goal_edit
    for each statement execute function refuse_change();

-- `claim` waits for a person who builds it with `geo`.
create type builder as enum ('factory', 'claim');

-- Fails on a database that has issues. No installation has any before the first release.
alter table issue
    add column product text not null check (product <> ''),
    add column owner_id uuid not null references person,
    -- Null for work that restores a promise of the map.
    add column goal_id uuid,
    -- `Vec<Covered>` in the crate api.
    add column covers jsonb not null default '[]'
        check (jsonb_typeof(covers) = 'array' and not covers @> '[null]'),
    -- `owner/name` of each repo that it may change, in the order in which they land.
    add column repos text[] not null default '{}'
        check (array_position(repos, null) is null and '' <> all (repos)),
    add column builder builder not null default 'factory',
    -- The planned `Vec<MapDifference>` in the crate api. Null means that the shape stays the same.
    add column map_change jsonb
        check (jsonb_typeof(map_change) = 'array' and map_change <> '[]'),
    -- The owners of every part that the plan or the build touches. Core reads them from
    -- the map, never from an agent.
    add column map_owners uuid[] not null default '{}',
    -- Rises when the issue goes back to Plan or Build. A run belongs to one attempt.
    add column attempt integer not null default 1 check (attempt > 0),
    -- Counts the builds that failed. An outage, a restart and a wrong check do not count.
    add column failures integer not null default 0 check (failures >= 0),
    -- Times that it went back. Both counts start again when a person has looked.
    add column returns integer not null default 0 check (returns >= 0),
    -- The outside problem that opened this issue, such as one alert.
    add column event_key text check (event_key <> ''),
    -- Why it was closed without a change. Null on a closed issue means that it was proven.
    add column dropped_because text check (dropped_because <> ''),
    add unique (id, product),
    add constraint its_goal_is_of_the_same_product
        foreign key (goal_id, product) references goal (id, product),
    add constraint a_drop_closes check (dropped_because is null or state = 'closed'),
    -- An issue can start as one line of text, but nothing is built from that.
    add constraint planned_before_build check (
        state = 'plan'
        or dropped_because is not null
        or (covers <> '[]' and repos <> '{}')
    );

-- An alert that fires again joins the open issue.
create unique index one_open_issue_for_each_problem
    on issue (product, event_key) where state <> 'closed';

create table issue_blocker (
    issue_id uuid not null references issue,
    blocker_id uuid not null references issue check (blocker_id <> issue_id),
    primary key (issue_id, blocker_id)
);

create type job as enum (
    'plan', 'write_checks', 'try_checks', 'build', 'check',
    'review', 'combine', 'land', 'live_check'
);
create type purpose as enum ('change', 'revert');
create type place as enum ('pod', 'local', 'core');
create type run_status as enum ('asked', 'started', 'ended');
create type outcome as enum ('passed', 'failed', 'wrong_check', 'broken', 'stopped');
create type cause as enum ('lost', 'timed_out', 'refused', 'unusable', 'broke_off');

-- One attempt at one step. Claims, merges and reverts are runs too.
create table run (
    -- Also the name of its pod and of its branch.
    id uuid primary key default uuidv7(),
    product text not null check (product <> ''),
    -- Null only for a check of the running product that no issue asked for.
    issue_id uuid,
    attempt integer check (attempt > 0),
    job job not null,
    -- What decides if the result still counts, such as the commits: what `Job` in the
    -- kernel holds and no other column does. The store of the runs defines its shape.
    input jsonb not null default '{}' check (jsonb_typeof(input) = 'object'),
    -- Main of each repo when it was asked for, so that its pod always starts from the same.
    main_commits jsonb not null default '{}' check (jsonb_typeof(main_commits) = 'object'),
    place place not null,
    -- Who does the work, and for whom. Both stay as they were when it was asked for, also
    -- when the issue gets another owner.
    app_id uuid not null references app,
    person_id uuid not null references person,
    status run_status not null default 'asked',
    outcome outcome,
    cause cause,
    -- What a pass leaves for the gates: `Output` in the kernel, in the same way.
    output jsonb check (jsonb_typeof(output) = 'object'),
    -- What it did and why it failed. See `Job::facts` in the kernel for who reads it.
    summary text check (summary <> ''),
    -- `RunResult` in the crate api: everything that it handed in, also when it failed.
    report jsonb check (jsonb_typeof(report) = 'object'),

    -- The move of a main branch.
    purpose purpose,
    repo text check (repo <> ''),
    base_commit text check (base_commit ~ '^([0-9a-f]{40}|[0-9a-f]{64})$'),
    head_commit text check (head_commit ~ '^([0-9a-f]{40}|[0-9a-f]{64})$'),
    landed_commit text check (landed_commit ~ '^([0-9a-f]{40}|[0-9a-f]{64})$'),
    -- The run that allows it: a green check, or for a revert the red one.
    proof_id uuid,

    -- What is needed to do it again or to compare it later.
    factory_version text check (factory_version <> ''),
    core_version text not null check (core_version <> ''),
    image text check (image <> ''),
    harness text check (harness <> ''),
    provider text check (provider <> ''),
    effort text check (effort <> ''),
    model_asked text check (model_asked <> ''),
    -- Differs when the provider answered with another model.
    model_answered text check (model_answered <> ''),
    seed bigint,
    cases integer check (cases > 0),
    cost_micro_usd bigint check (cost_micro_usd >= 0),
    -- Where the cleaned conversation is kept.
    conversation text check (conversation <> ''),

    -- The order of the runs is the order of their ids.
    created_at timestamptz not null default clock_timestamp(),
    started_at timestamptz,
    expires_at timestamptz not null,
    ended_at timestamptz,

    unique (id, issue_id),
    unique (id, product),
    unique (id, app_id, person_id),
    constraint its_issue_is_of_the_same_product
        foreign key (issue_id, product) references issue (id, product),
    foreign key (proof_id, issue_id) references run (id, issue_id),
    constraint only_a_live_check_has_no_issue check (
        num_nonnulls(issue_id, attempt) = 2
        or (num_nonnulls(issue_id, attempt) = 0 and job = 'live_check')
    ),
    constraint only_a_build_leaves_the_pods check (
        case place
            when 'core' then job in ('land', 'combine')
            when 'local' then job = 'build'
            else job not in ('land', 'combine')
        end
    ),
    constraint only_pods_have_an_image check (image is null or place = 'pod'),
    constraint a_result_from_a_pod_has_its_image check (
        report is null or place <> 'pod' or image is not null
    ),
    constraint an_agent_is_whole check (
        num_nonnulls(harness, provider, model_asked) in (0, 3)
        and (effort is null or harness is not null)
    ),
    constraint started_with_a_time check (status <> 'started' or started_at is not null),
    constraint ended_with_an_outcome check (
        num_nonnulls(outcome, ended_at) = case status when 'ended' then 2 else 0 end
    ),
    constraint broken_with_a_cause check ((cause is not null) = (outcome is not null and outcome = 'broken')),
    -- See `Job::can_end_with` in the kernel.
    constraint the_outcome_fits_the_job check (
        case outcome
            when 'failed' then job <> 'land'
            when 'wrong_check' then job = 'check'
            else true
        end
    ),
    constraint a_pass_leaves_its_output check (
        (output is not null) = (
            outcome is not distinct from 'passed'
            and job in ('write_checks', 'build', 'check', 'combine')
        )
    ),
    constraint nothing_proves_itself check (proof_id <> id),
    constraint a_landing_is_whole check (
        num_nonnulls(repo, base_commit, head_commit) = case job when 'land' then 3 else 0 end
        and (purpose is not null) = (job in ('land', 'combine'))
        and (proof_id is not null) = (
            job = 'land' or (job = 'combine' and purpose is not distinct from 'revert')
        )
    ),
    constraint only_a_landing_lands check (
        (landed_commit is not null) = (job = 'land' and outcome is not distinct from 'passed')
    )
);

create index runs_of_an_issue on run (issue_id, attempt);
create unique index one_build_for_each_issue on run (issue_id) where job = 'build' and status <> 'ended';
create unique index one_landing_for_each_repo on run (lower(repo)) where job = 'land' and status <> 'ended';

-- The history points to what a run left, such as the plan of an issue in its report.
create trigger a_result_is_final before update or delete on run
    for each row when (old.status = 'ended') execute function refuse_change();
create trigger results_are_final before truncate on run
    for each statement execute function refuse_change();

create type decision_subject as enum (
    'goal', 'map_change', 'merge', 'access', 'question', 'failed_check', 'pause', 'trust'
);

create table decision (
    id uuid primary key default uuidv7(),
    product text not null check (product <> ''),
    goal_id uuid,
    issue_id uuid,
    -- The run that a question is about.
    run_id uuid,
    subject decision_subject not null,
    -- Names exactly what the answer covers, such as a commit. A later version needs a new answer.
    version text not null check (version <> ''),
    -- What the person read before the answer.
    question text not null check (question <> ''),
    -- One row for each person who must answer. Null when nobody was asked,
    -- because an agent or core decided alone.
    asked_id uuid references person,
    options jsonb not null check (jsonb_typeof(options) = 'array'),
    answer text check (answer <> ''),
    reason text check (reason <> ''),
    -- The history of the answer also names the run and the person behind an app.
    answered_by uuid,
    answered_by_kind actor_kind,
    answered_at timestamptz,
    replaces_id uuid unique references decision,
    constraint its_goal_is_of_the_same_product
        foreign key (goal_id, product) references goal (id, product),
    constraint its_issue_is_of_the_same_product
        foreign key (issue_id, product) references issue (id, product),
    constraint its_run_is_of_the_same_product
        foreign key (run_id, product) references run (id, product),
    constraint an_answer_is_whole check (
        num_nonnulls(answer, reason, answered_by, answered_by_kind, answered_at) in (0, 5)
    ),
    foreign key (answered_by, answered_by_kind) references actor (id, kind),
    constraint only_a_person_answers_for_a_person check (
        asked_id is null or answered_by_kind is null or answered_by_kind = 'person'
    ),
    -- Only a question can be decided without a person. Who pauses a product asks themself.
    constraint an_approval_asks_a_person check (subject = 'question' or asked_id is not null),
    constraint only_a_person_answers_about_a_run check (
        run_id is null or answered_by_kind is null or answered_by_kind = 'person'
    ),
    constraint an_approval_names_its_object check (
        case subject
            when 'goal' then goal_id is not null
            when 'map_change' then issue_id is not null
            when 'merge' then issue_id is not null
            when 'access' then run_id is not null
            when 'failed_check' then num_nonnulls(issue_id, run_id) = 2
            else true
        end
    ),
    constraint an_approval_is_yes_or_no check (
        subject in ('question', 'failed_check') or answer is null or answer in ('yes', 'no')
    ),
    constraint nobody_waits_unasked check (asked_id is not null or answer is not null)
);

-- An index takes no long text, and the version of a goal holds its words.
create unique index one_open_question_for_each_person
    on decision (asked_id, product, subject, md5(version), issue_id, goal_id, run_id) nulls not distinct
    where answer is null;

create trigger an_answer_is_final before update or delete on decision
    for each row when (old.answer is not null) execute function refuse_change();
create trigger answers_are_final before truncate on decision
    for each statement execute function refuse_change();

create table event (
    -- The history in the order of the commits. See `Change` in history.rs.
    seq bigint generated always as identity primary key,
    -- `geonosis`, or the name of a source.
    source text not null check (source <> ''),
    -- The id that the source gave. It is the same when the source sends the event again.
    id text not null check (id <> ''),
    type text not null check (type <> ''),
    product text check (product <> ''),
    subject text not null check (subject <> ''),
    time timestamptz not null,
    -- The shape of `data`, which can never be rewritten.
    version integer not null check (version > 0),
    -- Never text that somebody wrote: it stays here forever, and other systems read it. A
    -- fact names the row that keeps the text, such as an edit of a goal.
    data jsonb not null,
    actor_id uuid,
    actor_kind actor_kind,
    -- For whom an app did it.
    person_id uuid references person,
    -- The run in which an app did it.
    run_id uuid,
    -- The other system, and the account there if it has one: `clock` or `github/ada`. It
    -- is no actor, so it has no rights here.
    outside text check (outside <> ''),
    unique (source, id),
    foreign key (actor_id, actor_kind) references actor (id, kind),
    constraint its_run_has_this_app_and_person
        foreign key (run_id, actor_id, person_id) references run (id, app_id, person_id),
    constraint the_actor_is_named check (
        num_nonnulls(actor_id, actor_kind) = case when outside is null then 2 else 0 end
    ),
    constraint only_an_app_acts_for_a_person check (
        person_id is null or actor_kind is not distinct from 'app'
    ),
    -- Postgres does not compare a run with its app and person when one of them is null.
    constraint a_run_acts_for_a_person check (run_id is null or person_id is not null)
);

create trigger the_history_is_final before update or delete or truncate on event
    for each statement execute function refuse_change();

-- How far core has read each source. It moves after the events before it are saved.
create table source (
    name text primary key check (name not in ('', 'geonosis')),
    cursor text not null
);

create index history_of_a_subject on event (subject, seq);
