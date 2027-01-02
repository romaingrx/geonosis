-- Takes migration 14 back, to run it on what the program saved. Nothing takes the value of
-- migration 13 away.
alter table run drop constraint a_run_read_a_version, drop column description_version;
alter table issue
    drop constraint an_issue_has_a_description,
    drop column kind,
    alter column id set default uuidv7();
alter table document disable trigger all;
alter table document_version disable trigger all;
delete from document_version using document where id = document_id and kind = 'description';
delete from document where kind = 'description';
alter table document_version enable trigger all;
alter table document enable trigger all;
