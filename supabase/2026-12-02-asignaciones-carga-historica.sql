begin;
create unique index if not exists ux_asignaciones_actas_empresa_numero
  on public.asignaciones_actas(empresa_clave,numero);
drop index if exists public.ux_asignaciones_actas_numero;

create or replace function public.asignaciones_importar_acta(p jsonb)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_actor text := nullif(auth.jwt()->>'email','');
  v_empresa text := upper(btrim(p->>'empresa_clave'));
  v_numero text := btrim(p->>'numero');
  v_fecha date := (p->>'fecha')::date;
  v_personal uuid := (p->>'personal_id')::uuid;
  v_acta public.asignaciones_actas;
  v_item jsonb;
  v_categoria text;
begin
  if v_actor is null or not exists(select 1 from public.usuarios where id=auth.uid() and estado='activo'
      and not coalesce(must_change_password,false)) then
    raise exception 'Sesión no válida.' using errcode='42501';
  end if;
  perform public.asig_puede();
  if v_numero is null or v_numero !~ '^[0-9]{3,}-[0-9]{4}$' or v_fecha is null or not exists(
    select 1 from public.personal where id=v_personal
  ) then raise exception 'Acta, fecha o destinatario inválidos.' using errcode='23514'; end if;
  if not exists(select 1 from public.admin_empresas where clave=v_empresa and activa) then
    raise exception 'Selecciona una empresa activa.' using errcode='23514';
  end if;
  if jsonb_typeof(p->'items') is distinct from 'array' then
    raise exception 'Agrega los renglones del acta.' using errcode='23514';
  end if;
  if jsonb_array_length(p->'items') not between 1 and 100 then
    raise exception 'Cada acta debe tener entre 1 y 100 renglones.' using errcode='23514';
  end if;
  insert into public.asignaciones_actas(numero,fecha,personal_id,empresa_clave,entrega_nombre,entrega_cedula,entrega_cargo,observaciones,creado_por)
  values(v_numero,v_fecha,v_personal,v_empresa,nullif(btrim(p->>'entrega_nombre'),''),nullif(btrim(p->>'entrega_cedula'),''),
    nullif(btrim(p->>'entrega_cargo'),''),nullif(btrim(p->>'observaciones'),''),v_actor) returning * into v_acta;
  for v_item in select value from jsonb_array_elements(p->'items') loop
    if coalesce(v_item->>'categoria','') not in ('linea','equipo','dotacion','epp','oficina','herramienta','otro')
       or nullif(btrim(v_item->>'descripcion'),'') is null
       or jsonb_typeof(v_item->'cantidad') is distinct from 'number'
       or (v_item->>'cantidad')::numeric <= 0
       or (v_item->>'categoria'='linea' and nullif(btrim(v_item->>'numero_linea'),'') is null) then
      raise exception 'Hay un renglón inválido en el acta %.',v_numero using errcode='23514';
    end if;
    v_categoria := case v_item->>'categoria' when 'epp' then 'dotacion' when 'linea' then 'linea'
      when 'equipo' then 'equipo' when 'oficina' then 'oficina' else v_item->>'categoria' end;
    perform public.asignacion_crear(jsonb_build_object(
      'personal_id',v_personal,'fecha',v_fecha,'acta_id',v_acta.id,'categoria',v_categoria,
      'descripcion',v_item->>'descripcion','cantidad',v_item->'cantidad','unidad',v_item->>'unidad',
      'serial',v_item->>'serial','numero_linea',v_item->>'numero_linea','operador',v_item->>'operador',
      'retornable',v_item->'retornable','observacion','Importación histórica sin movimiento de stock.'
    ),v_actor,null);
  end loop;
  return v_acta.id;
end $$;
revoke all on function public.asignaciones_importar_acta(jsonb) from public, anon;
grant execute on function public.asignaciones_importar_acta(jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
