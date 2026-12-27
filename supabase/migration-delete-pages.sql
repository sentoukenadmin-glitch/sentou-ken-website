-- Run once: lets the admin delete pages they created in Edit Pages.
create policy "Admin can delete page content" on page_content for delete to authenticated using (true);
notify pgrst, 'reload schema';
