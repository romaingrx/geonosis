-- Every issue has a description from the start, with the id of the issue.
lock table issue in access exclusive mode;

-- The history knows who created each issue, and when. An app creates it for a person. An
-- issue that is not in the history leaves no version, and the key of its document refuses it.
with described as (
    insert into document (id, kind, product)
    select id, 'description', product from issue
)
insert into document_version (document_id, number, content, saved_by, saved_at)
select
    issue.id,
    1,
    '{"text": ""}',
    case event.actor_kind when 'person' then event.actor_id else event.person_id end,
    event.time
from issue
join event on source = 'geonosis' and subject = 'issue/' || issue.number
    and event.product = issue.product and type = 'issue.created';

alter table issue
    alter column id drop default,
    add column kind document_kind not null generated always as ('description') stored,
    add constraint an_issue_has_a_description
        foreign key (id, kind, product) references document (id, kind, product);

-- The version that its agent read. Null for an agent that must not read it, and for a run
-- from before there were descriptions.
alter table run
    add column description_version integer,
    add constraint a_run_read_a_version
        foreign key (issue_id, description_version)
        references document_version (document_id, number);
