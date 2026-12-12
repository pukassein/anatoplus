-- CPI 2027 plan catalog.
-- Keeps historical plan rows and prices for referential integrity but exposes
-- only the two current plans. Existing price values are never overwritten.

alter table public."Plans"
  add column if not exists is_active boolean not null default true;

insert into public."Plans"
  ("id_Plan", nombre, precio, descripcion, tipo_plan, "createdAt", "updatedAt", is_active)
values
  (
    1,
    'Plan Básico',
    0,
    '[{"name":"Acceso al banco de preguntas","included":true},{"name":"Práctica por temas","included":true},{"name":"Resolución de preguntas","included":true},{"name":"Seguimiento básico del avance","included":true}]',
    'Ideal para quienes quieren practicar por su cuenta y enfocarse en resolver preguntas de examen.',
    now(),
    now(),
    true
  ),
  (
    2,
    'Plan Completo',
    0,
    '[{"name":"Todo lo del banco de preguntas","included":true},{"name":"Videoaulas","included":true},{"name":"Materiales de repaso","included":true},{"name":"Simulacros","included":true},{"name":"Simulacros evaluados por el profesor","included":true}]',
    'Una preparación más completa, con práctica, contenido guiado y acompañamiento académico.',
    now(),
    now(),
    true
  )
on conflict ("id_Plan") do update set
  nombre = excluded.nombre,
  descripcion = excluded.descripcion,
  tipo_plan = excluded.tipo_plan,
  "updatedAt" = now(),
  is_active = true;

update public."Plans"
set is_active = false
where "id_Plan" not in (1, 2);

comment on column public."Plans".is_active is
  'Controls whether a plan appears in the current student and admin catalog.';
