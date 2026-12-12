-- Adds reversible student-dashboard visibility controls to study modules.
-- Existing modules remain visible. Hidden modules and their related content,
-- questions, and student progress are not deleted or modified.

alter table public."Modulos"
  add column if not exists visible_on_dashboard boolean not null default true;

comment on column public."Modulos".visible_on_dashboard is
  'When false, the module is hidden from student dashboards but remains manageable by admins.';
