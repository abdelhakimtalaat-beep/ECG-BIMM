-- BIM Tools: the Administrator ticks which tools are available for general access (guest) accounts.
-- The first time this runs, every existing tool is ticked, so nothing disappears for general access today; new tools start unticked.
-- Safe to re-run (the backfill only runs when the column is added). Run in Supabase BEFORE pushing the code.
do $$
begin
  if not exists (select 1 from information_schema.columns where table_name = 'bim_tools' and column_name = 'general_access') then
    alter table bim_tools add column general_access boolean not null default false;
    update bim_tools set general_access = true;
  end if;
end $$;
