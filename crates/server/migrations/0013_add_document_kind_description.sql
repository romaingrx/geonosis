-- A migration of its own, because Postgres uses a new value only after the commit.
alter type document_kind add value 'description';
