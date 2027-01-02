-- Takes migration 15 back, to run it on what the program saved.
alter table comment
    drop column document_id,
    drop column document_version,
    alter column issue_id set not null;
drop function kind_of, product_of;
-- And what migration 20 links to a version.
alter table run drop constraint a_goal_version_exists;
