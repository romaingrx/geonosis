-- How a person can answer, see `Input` of the API.
alter table decision drop constraint decision_options_check;
alter table decision alter column options type jsonb using case
    when from_run then jsonb_build_object('kind', 'write', 'suggestions', options)
    else jsonb_build_object('kind', 'pick', 'options', options)
end;
alter table decision rename column options to input;
alter table decision add constraint an_input_is_complete check (coalesce(
    case input ->> 'kind'
        when 'pick' then jsonb_typeof(input -> 'options') = 'array'
        when 'write' then jsonb_typeof(input -> 'suggestions') = 'array'
    end, false));
