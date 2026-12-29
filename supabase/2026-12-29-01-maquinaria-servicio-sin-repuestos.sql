create schema if not exists private;

create or replace function private.maquinaria_crear_solicitud_trabajo(p_id uuid, p_actor text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_orden public.maquinaria_ordenes_servicio%rowtype;
  v_equipo text;
  v_id uuid;
  v_codigo text;
  v_year text;
  v_finalidad text;
begin
  select * into v_orden from public.maquinaria_ordenes_servicio where id = p_id for update;
  if not found then raise exception 'La orden no existe.' using errcode = 'P0002'; end if;
  if v_orden.orden_compra_id is not null then
    select id, codigo into strict v_id, v_codigo from public.ordenes where id = v_orden.orden_compra_id;
    return jsonb_build_object('id', v_id, 'codigo', v_codigo);
  end if;
  if v_orden.estado not in ('abierta','repuestos') or nullif(btrim(v_orden.descripcion),'') is null then
    raise exception 'La orden debe estar abierta y tener una descripción de trabajo.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(v_orden.repuestos) r where coalesce((r->>'a_comprar')::numeric, 0) > 0) then
    raise exception 'Esta orden tiene repuestos por pedir. Usa el envío de repuestos.' using errcode = '22023';
  end if;

  select equipo into v_equipo from public.maquinaria_equipos where id = v_orden.equipo_id;
  v_year := extract(year from now() at time zone 'America/Caracas')::int::text;
  v_codigo := 'SS-' || v_year || '-' || lpad(public.next_correlativo('ss-' || v_year)::text, 4, '0');
  v_finalidad := v_orden.descripcion;
  insert into public.ordenes (
    codigo, tipo, solicitante_email, solicitante, unidad_solicitante, items, total, total_moneda,
    estado, notas, finalidad, clasificacion, urgente, detalle_servicio, historial, afecta_inventario
  ) values (
    v_codigo, 'servicio', coalesce(nullif(v_orden.created_by, ''), p_actor),
    upper(coalesce(nullif(v_orden.actor_name, ''), nullif(v_orden.responsable, ''), p_actor)),
    'MAQUINARIA',
    jsonb_build_array(jsonb_build_object(
      'sku', 'SRV-' || v_orden.codigo, 'nombre', 'Servicio de maquinaria · ' || coalesce(v_equipo, v_orden.codigo),
      'cantidad', 1, 'precio', 0, 'unidad', 'servicio', 'comprar', true, 'es_servicio', true,
      'categoria_servicio', 'MANTENIMIENTO', 'equipo_id', v_orden.equipo_id, 'equipo_nombre', v_equipo,
      'orden_servicio', v_orden.codigo, 'finalidad', v_finalidad
    )), 0, 'USD', 'pendiente',
    'Orden de servicio ' || v_orden.codigo || ' · ' || coalesce(v_equipo, 'Maquinaria') || '.',
    v_finalidad, array['Servicios'], v_orden.urgencia = 'urgente', '[]'::jsonb,
    jsonb_build_array(jsonb_build_object('at',now(),'evento','creada','actor',p_actor)), false
  ) returning id into v_id;
  update public.maquinaria_ordenes_servicio set orden_compra_id = v_id where id = p_id;

  insert into public.notificaciones (destino, kind, title, message, link, dedup_key)
  values ('analista_de_compras', 'info', 'Solicitud de Servicio ' || v_codigo || ' · ' || v_orden.codigo,
    'Trabajo de maquinaria para cotizar · ' || coalesce(v_equipo, 'Maquinaria'),
    '#/app/pedidos?tab=servicios&detalle=' || v_id::text, 'maq-os-sp-' || p_id::text)
  on conflict do nothing;
  return jsonb_build_object('id',v_id,'codigo',v_codigo);
end;
$$;

revoke all on function private.maquinaria_crear_solicitud_trabajo(uuid, text) from public, anon, authenticated;

create or replace function public.maquinaria_pedir_trabajo_orden(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (public.is_admin() or public.puede('maquinaria')) then
    raise exception 'No tienes permiso de Maquinaria.' using errcode = '42501';
  end if;
  return private.maquinaria_crear_solicitud_trabajo(p_id, coalesce(auth.jwt()->>'email','sistema'));
end;
$$;

revoke all on function public.maquinaria_pedir_trabajo_orden(uuid) from public, anon;
grant execute on function public.maquinaria_pedir_trabajo_orden(uuid) to authenticated;
notify pgrst, 'reload schema';
