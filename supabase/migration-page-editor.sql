-- Run once: storage for the admin "Edit Pages" screen.
create table if not exists page_content (
  page text primary key,
  html text not null,
  title text,
  description text,
  updated_at timestamptz not null default now()
);
create table if not exists page_history (
  id bigint generated always as identity primary key,
  page text not null,
  html text not null,
  title text,
  description text,
  saved_at timestamptz not null default now()
);
alter table page_content enable row level security;
alter table page_history enable row level security;
create policy "Public can view page content" on page_content for select using (true);
create policy "Admin can insert page content" on page_content for insert to authenticated with check (true);
create policy "Admin can update page content" on page_content for update to authenticated using (true);
create policy "Admin can view page history" on page_history for select to authenticated using (true);
create policy "Admin can insert page history" on page_history for insert to authenticated with check (true);
-- The server's clock decides which version is newest, not the admin's computer
create or replace function stamp_page_content() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger stamp_page_content before insert or update on page_content for each row execute function stamp_page_content();
notify pgrst, 'reload schema';
