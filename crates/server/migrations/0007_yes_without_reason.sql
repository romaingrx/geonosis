-- `SubjectColumn::needs_reason` in the server says which answer needs a reason.
alter table decision
    drop constraint an_answer_is_whole,
    add constraint an_answer_is_whole check (
        num_nonnulls(answer, answered_by, answered_by_kind, answered_at) in (0, 4)
    ),
    add constraint only_an_answer_has_a_reason check (reason is null or answer is not null);
