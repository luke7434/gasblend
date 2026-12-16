-- This project does not grant table access to the API roles by default.
-- Give signed-in users exactly what the app needs and nothing more.
-- Row level security policies still apply on top of these grants.
-- Logged-out visitors (anon) get no access at all.

grant select, insert, update on public.customers to authenticated;
grant select, insert on public.cylinder_types to authenticated;
grant select, insert on public.fills to authenticated;   -- no update/delete: the fill log can't be changed
grant select, update on public.settings to authenticated;
