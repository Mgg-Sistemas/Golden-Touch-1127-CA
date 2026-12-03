begin;
create table if not exists public.asignaciones_categorias (
  alcance text not null check (alcance in ('bienes','dotacion','vehiculo','vehiculos')),
  nombre text not null check (char_length(nombre) between 1 and 80 and nombre=upper(btrim(nombre))),
  created_at timestamptz not null default now(),
  primary key (alcance,nombre)
);
alter table public.asignaciones_categorias enable row level security;
revoke all on public.asignaciones_categorias from public, anon, authenticated;
grant select,insert on public.asignaciones_categorias to authenticated;
drop policy if exists asignaciones_cat_leer on public.asignaciones_categorias;
create policy asignaciones_cat_leer on public.asignaciones_categorias for select to authenticated using (public.is_admin() or public.puede_leer('asignaciones'));
drop policy if exists asignaciones_cat_insertar on public.asignaciones_categorias;
create policy asignaciones_cat_insertar on public.asignaciones_categorias for insert to authenticated with check (public.is_admin() or public.puede('asignaciones'));
alter table public.asignaciones add column if not exists categoria_personalizada text;
alter table public.asignaciones add column if not exists serial_linea text;
alter table public.asignaciones drop constraint if exists asignaciones_categoria_check;
alter table public.asignaciones add constraint asignaciones_categoria_check
  check(categoria in ('dotacion','linea','equipo','equipo_linea','oficina','herramienta','vehiculo','otro'));
do $patch$
declare anterior text; nueva text;
begin
  anterior := pg_get_functiondef('public.asignacion_crear(jsonb,text,text)'::regprocedure);
  if position('serial_linea' in anterior)=0 then
    nueva := replace(anterior,'numero_linea, operador, retornable','numero_linea, operador, serial_linea, categoria_personalizada, retornable');
    nueva := replace(nueva, $ancla$nullif(trim(p->>'operador'),''), v_ret,$ancla$,
      $valor$nullif(trim(p->>'operador'),''), nullif(trim(p->>'serial_linea'),''), nullif(trim(p->>'categoria_personalizada'),''), v_ret,$valor$);
    if position('serial_linea, categoria_personalizada' in nueva)=0 or position($ancla$p->>'serial_linea'$ancla$ in nueva)=0 then
      raise exception 'No se pudo ampliar asignacion_crear';
    end if;
    execute nueva;
  end if;
  anterior := pg_get_functiondef('public.asignacion_editar(uuid,jsonb,text,text)'::regprocedure);
  if position('serial_linea' in anterior)=0 then
    nueva := replace(anterior, $ancla$operador = nullif(trim(p->>'operador'),''),$ancla$,
      $valor$operador = nullif(trim(p->>'operador'),''),
    serial_linea = case when p ? 'serial_linea' then nullif(trim(p->>'serial_linea'),'') else a.serial_linea end,
    categoria_personalizada = case when p ? 'categoria_personalizada' then nullif(trim(p->>'categoria_personalizada'),'') else a.categoria_personalizada end,$valor$);
    if nueva=anterior then raise exception 'No se pudo ampliar asignacion_editar'; end if;
    execute nueva;
  end if;
end
$patch$;
notify pgrst, 'reload schema';
commit;
