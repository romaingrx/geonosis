-- For a query about something else that needs what a document is.
create function kind_of(document uuid) returns document_kind
language sql stable
return (select kind from document where id = kind_of.document);

create function product_of(document uuid) returns text
language sql stable
return (select product from document where id = product_of.document);

-- A comment on the words of a document belongs to the document, so it reaches everything
-- that works from it. Any other one belongs to an issue.
alter table comment
    alter column issue_id drop not null,
    add column document_id uuid
        generated always as ((about #>> '{source,document}')::uuid) stored,
    add column document_version integer
        generated always as ((about #>> '{source,version}')::integer) stored,
    add constraint a_comment_has_one_place check (num_nonnulls(issue_id, document_id) = 1),
    add constraint a_document_has_its_version
        check (num_nonnulls(document_id, document_version) in (0, 2)),
    add constraint a_comment_is_about_a_version
        foreign key (document_id, document_version)
        references document_version (document_id, number);

create index comments_of_a_document on comment (document_id) where document_id is not null;
