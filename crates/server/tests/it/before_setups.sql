-- Takes migration 19 back, to run it on what the program saved.
alter table run
    drop constraint only_an_agent_has_a_setup,
    drop constraint a_run_has_a_saved_setup,
    drop column setup_version,
    add column factory_version text check (factory_version <> '');
alter table issue drop constraint an_issue_has_a_saved_setup, drop column setup_version;
drop table setup_version;
