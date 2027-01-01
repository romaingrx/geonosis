-- Two commits never show that an interface changed, so a plan can no longer name it. An
-- answer about such a plan keeps its words in `decision.version`, and counts only for them.
update issue
set map_change = nullif(
    jsonb_path_query_array(map_change, '$[*] ? (@.kind != "interface_changed")'), '[]'
)
where map_change @> '[{"kind": "interface_changed"}]';

alter table run disable trigger a_result_is_final;
update run
set report = jsonb_set(
    report,
    '{map_change}',
    jsonb_path_query_array(report -> 'map_change', '$[*] ? (@.kind != "interface_changed")')
)
where report -> 'map_change' @> '[{"kind": "interface_changed"}]';
alter table run enable trigger a_result_is_final;
