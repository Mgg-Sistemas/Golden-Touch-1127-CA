begin;

-- Valida el renglón contra el producto y la cantidad del envío.
create or replace function public._conteo_traslado(p_item jsonb, p_conteo jsonb)
returns jsonb language plpgsql immutable set search_path=pg_catalog as $$
declare
  enviado numeric := (p_item->>'cantidad')::numeric;
  recibido numeric;
  motivo text := nullif(btrim(p_conteo->>'motivo'), '');
begin
  if jsonb_typeof(p_conteo) is distinct from 'object'
     or (p_conteo->>'producto_id') is distinct from (p_item->>'producto_id')
     or jsonb_typeof(p_conteo->'cantidad_recibida') is distinct from 'number' then
    raise exception 'Confirma cuánto llegó de %.', p_item->>'nombre' using errcode='23514';
  end if;
  recibido := (p_conteo->>'cantidad_recibida')::numeric;
  if recibido < 0 or recibido > enviado or round(recibido,4) <> recibido then
    raise exception 'Cantidad recibida inválida para %.', p_item->>'nombre' using errcode='23514';
  end if;
  if recibido < enviado and (motivo is null or length(motivo)>500) then
    raise exception 'Indica el motivo del faltante de %.', p_item->>'nombre' using errcode='23514';
  end if;
  return jsonb_build_object('producto_id',p_item->>'producto_id','cantidad_recibida',recibido,
    'faltante',enviado-recibido,'motivo',case when recibido < enviado then motivo end);
end $$;
revoke all on function public._conteo_traslado(jsonb,jsonb) from public, anon, authenticated;

create or replace function public.traslado_transito_recibir_detalle(p_id uuid, p jsonb)
returns public.traslados_transito
language plpgsql security definer set search_path to 'public' as $$
declare
  v_email text := lower(nullif(auth.jwt()->>'email', ''));
  v_nombre text := nullif(btrim(coalesce(p->>'actor_name', '')), '');
  v_nota text := nullif(btrim(coalesce(p->>'nota', '')), '');
  v_t public.traslados_transito;
  it jsonb;
  v_detalle jsonb;
  v_cantidad numeric;
  v_dst public.productos;
  v_pre text;
  v_sku text;
  v_creado boolean;
  v_m public.movimientos;
  v_res jsonb := '[]'::jsonb;
begin
  if v_email is null then raise exception 'Sesión no válida.' using errcode = '42501'; end if;
  select * into v_t from public.traslados_transito where id = p_id for update;
  if v_t.id is null then raise exception 'No se encontró el traslado.' using errcode = '23503'; end if;
  if v_t.estado <> 'en_transito' then raise exception 'Ese traslado ya no está en tránsito (%).', v_t.estado using errcode = '23514'; end if;
  if not public.puede_escribir_almacen(v_t.destino) then
    raise exception 'No tienes permiso para dar entrada en %.', v_t.destino using errcode = '42501';
  end if;

  if jsonb_typeof(p->'conteos') is distinct from 'array' then
    raise exception 'Confirma cada producto del traslado.' using errcode='23514';
  end if;
  if jsonb_array_length(p->'conteos') <> jsonb_array_length(v_t.items) then
    raise exception 'Confirma todos los productos del traslado.' using errcode='23514';
  end if;

  for i in 0 .. jsonb_array_length(v_t.items) - 1 loop
    it := v_t.items->i;
    v_detalle := public._conteo_traslado(it, p->'conteos'->i);
    v_cantidad := (v_detalle->>'cantidad_recibida')::numeric;
    if v_cantidad = 0 then
      v_res := v_res || jsonb_build_array(v_detalle || jsonb_build_object(
        'codigo',it->>'codigo','producto_destino_id',null,'sku_destino',null,'creado_en_destino',false,'stock_destino',null));
      continue;
    end if;
    v_creado := false;
    v_dst := null;
    select * into v_dst from public.productos
     where estado = 'activo' and almacen = v_t.destino
       and lower(public.sin_acentos(btrim(nombre))) = lower(public.sin_acentos(btrim(it->>'nombre')))
     limit 1 for update;
    if v_dst.id is not null and upper(btrim(coalesce(v_dst.unidad, ''))) <> upper(btrim(coalesce(it->>'unidad', ''))) then
      raise exception 'En % «%» está en «%» y el traslado viene en «%»: corrige la unidad antes de recibir.',
        v_t.destino, v_dst.nombre, v_dst.unidad, it->>'unidad' using errcode = '23514';
    end if;
    if v_dst.id is null then
      v_pre := public._prefijo_categoria_interno(it->>'categoria');
      v_sku := v_pre || '-' || lpad(public.next_sku(v_pre, 1)::text, 3, '0');
      insert into public.productos (sku, nombre, categoria, unidad, stock, stock_min, precio, almacen, estado)
      values (v_sku, it->>'nombre', it->>'categoria', it->>'unidad', 0, 0, coalesce((it->>'precio')::numeric, 0), v_t.destino, 'activo')
      returning * into v_dst;
      v_creado := true;
    end if;
    v_m := public.registrar_movimiento_stock(jsonb_build_object(
      'producto_id', v_dst.id, 'tipo', 'transferencia', 'delta', v_cantidad,
      'precio_unitario', (it->>'costo')::numeric,
      'actor', v_email, 'actor_name', v_nombre,
      'ref_tipo', 'traslado_almacen', 'ref_codigo', it->>'codigo',
      'detalle', 'Traslado ' || (it->>'codigo') || ' desde ' || v_t.origen
        || coalesce(' · ' || v_t.nota, '') || ' · recibido ' || v_t.codigo || coalesce(' · Faltante: ' || (v_detalle->>'motivo'), '') || ' (teléfono)'));
    v_res := v_res || jsonb_build_array(v_detalle || jsonb_build_object(
      'codigo', it->>'codigo', 'producto_destino_id', v_dst.id, 'sku_destino', v_dst.sku,
      'creado_en_destino', v_creado, 'stock_destino', v_m.stock_despues));
  end loop;

  update public.traslados_transito
     set estado = 'recibido', recibido_por = v_email, recibido_por_nombre = v_nombre, recibido_en = now(),
         nota_recepcion = v_nota, fotos_recepcion = public._traslado_fotos_validas(p->'fotos'), resultado = v_res
   where id = p_id
  returning * into v_t;
  return v_t;
end $$;

revoke all on function public.traslado_transito_recibir_detalle(uuid,jsonb) from public, anon;
grant execute on function public.traslado_transito_recibir_detalle(uuid,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
