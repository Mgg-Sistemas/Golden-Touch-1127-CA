-- La selección fiscal de GT admite servicios y comprobantes fiscales externos sin OC.
-- Las devoluciones de mercancía se consultan en el flujo de Compras.
create or replace function public.es_reintegro_fiscal_servicio_gt(p_orden_id uuid, p_datos jsonb)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(
    (select o.tipo = 'servicio' from public.ordenes o where o.id = p_orden_id),
    coalesce(btrim(p_datos->>'codigoOc'), '') !~* '^OC-'
  ) and coalesce(p_datos->>'tipoRetencion', '') !~* 'descuento[[:space:]]+compra';
$$;
revoke all on function public.es_reintegro_fiscal_servicio_gt(uuid, jsonb) from public, anon, authenticated;

create or replace function public.reporte_reintegros_gestion(p_desde date, p_hasta date, p_retenciones boolean)
returns table (
  id uuid, fecha date, origen text, codigo text, proveedor text, rif text,
  factura text, comprobante text, monto numeric, moneda text, estado text,
  fecha_ingreso text, referencia text, cruce text, orden_id uuid, aviso jsonb, fecha_emision text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not (public.is_admin() or case when p_retenciones
    then (public.puede_leer('retenciones') or public.puede('retenciones')) else (public.puede_leer('compras') or public.puede('compras')) end) then
    raise exception 'Sin permiso para consultar reintegros' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_desde > p_hasta then
    raise exception 'Rango inválido' using errcode = '22023';
  end if;

  return query
  with reintegros as (
    select r.id, r.created_at, 'Compras'::text as origen, r.orden_id,
      '{}'::jsonb as datos, r.monto, r.moneda::text as moneda, r.estado::text as estado,
      (r.recibido_at at time zone 'America/Caracas')::date::text as fecha_ingreso,
      r.referencia, r.movimiento_id, r.aviso_compras
    from public.compras_reintegros r
    where not p_retenciones and r.monto > 0
      and r.created_at >= p_desde::timestamp at time zone 'America/Caracas'
      and r.created_at < (p_hasta + 1)::timestamp at time zone 'America/Caracas'
    union all
    select r.id, r.created_at, 'Retenciones', v.orden_id, r.datos,
      case when r.moneda = 'Bs' then r.monto_bs else r.monto end, r.moneda,
      r.estado, r.fecha_reintegro::text, r.referencia, r.movimiento_id, r.aviso_compras
    from public.retencion_reintegros r
    left join lateral (
      select case when count(distinct x.orden_id) = 1 then (array_agg(distinct x.orden_id))[1] end as orden_id
      from (
        select r.orden_id
        union all select d.orden_id from public.retencion_documentos d
          where d.id = r.documento_id and d.empresa_id = r.empresa_id
        union all select ro.orden_id from public.retencion_documento_origenes ro
          join public.retencion_documentos d on d.id = ro.documento_id
          where d.id = r.documento_id and d.empresa_id = r.empresa_id
      ) x
    ) v on true
    where r.empresa_id = 'empresa-golden-touch'
      and public.es_reintegro_fiscal_servicio_gt(v.orden_id, r.datos)
      and (p_retenciones or not public.reintegro_es_documento_fuera_de_compras(r.documento_id, r.empresa_id, r.orden_id))
      and case when r.moneda = 'Bs' then r.monto_bs else r.monto end > 0
      and r.created_at >= p_desde::timestamp at time zone 'America/Caracas'
      and r.created_at < (p_hasta + 1)::timestamp at time zone 'America/Caracas'
  )
  select r.id, (r.created_at at time zone 'America/Caracas')::date, r.origen,
    case when r.origen = 'Compras' then
      coalesce(
        case when btrim(o.oc_codigo) ~* '^(OC|SV|CS)-' then btrim(o.oc_codigo) end,
        case when btrim(o.codigo) ~* '^(OC|SV|CS)-' then btrim(o.codigo) end
      )
    else coalesce(nullif(o.oc_codigo, ''), nullif(r.datos->>'codigoOc', ''), o.codigo)
    end::text,
    coalesce(nullif(r.datos->>'proveedor', ''), p.razon_social)::text,
    coalesce(nullif(r.datos->>'proveedorRif', ''), p.rif)::text,
    case when jsonb_typeof(r.datos->'facturas') = 'array' then
      (select string_agg(f.numero, ', ' order by f.posicion)
       from jsonb_array_elements_text(r.datos->'facturas') with ordinality f(numero, posicion))
    end,
    r.datos->>'numeroComprobante', r.monto, r.moneda,
    case r.estado when 'recibido' then 'Reintegrado'
      when 'historico_por_verificar' then 'Histórico por verificar' else 'Pendiente' end,
    r.fecha_ingreso, r.referencia,
    case
      when r.estado = 'pendiente' and r.movimiento_id is null and o.id is not null then 'Sin ingreso'
      when o.id is null or r.estado = 'historico_por_verificar' then 'Por verificar'
      when r.estado = 'recibido' and m.id is not null and m.tipo::text = 'ingreso'
        and m.monto = r.monto and lower(m.moneda::text) = lower(r.moneda)
        and (m.ref_orden_id is null or m.ref_orden_id = o.id)
        and to_jsonb(m)->>'revertido_en' is null
        and to_jsonb(m)->>'reverso_de_id' is null
        and to_jsonb(m)->>'eliminado_en' is null then 'Verificado'
      else 'Por verificar'
    end, o.id, r.aviso_compras - 'registradoPor',
    case when r.datos->>'fechaEmision' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then r.datos->>'fechaEmision' end
  from reintegros r
  left join public.ordenes o on o.id = r.orden_id
  left join public.proveedores p on p.id = o.proveedor_id
  left join public.movimientos_caja m on m.id = r.movimiento_id;
end;
$$;

revoke all on function public.reporte_reintegros_gestion(date, date, boolean) from public, anon;
grant execute on function public.reporte_reintegros_gestion(date, date, boolean) to authenticated;

create or replace function public.listar_reintegros_fiscales_gt(p_retenciones boolean)
returns table (id uuid, created_at timestamptz, registro jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not (public.is_admin() or case when p_retenciones
    then public.puede_leer('retenciones') or public.puede('retenciones')
    else public.puede_leer('compras') or public.puede('compras') end) then
    raise exception 'Sin permiso para consultar reintegros fiscales' using errcode = '42501';
  end if;
  return query
    select r.id, r.created_at, jsonb_build_object(
      'id', r.id, 'empresa_id', r.empresa_id, 'orden_id', o.id,
      'estado', r.estado, 'monto_bs', r.monto_bs, 'monto_usd', r.monto_usd, 'moneda', r.moneda,
      'documento_id', r.documento_id, 'fecha_reintegro', r.fecha_reintegro, 'aviso_compras', r.aviso_compras - 'registradoPor' - 'referencia',
      'datos', jsonb_build_object(
        'codigoOc', coalesce(nullif(o.oc_codigo, ''), nullif(r.datos->>'codigoOc', ''), o.codigo),
        'proveedor', coalesce(nullif(r.datos->>'proveedor', ''), p.razon_social, 'Proveedor'),
        'proveedorRif', coalesce(nullif(r.datos->>'proveedorRif', ''), p.rif),
        'facturas', coalesce(r.datos->'facturas', '[]'::jsonb),
        'numeroComprobante', r.datos->>'numeroComprobante',
        'fechaEmision', r.datos->>'fechaEmision',
        'tipoRetencion', r.datos->>'tipoRetencion',
        'registradoEn', r.created_at
      )
    )
    from public.retencion_reintegros r
    left join lateral (
      select case when count(distinct x.orden_id) = 1 then (array_agg(distinct x.orden_id))[1] end as orden_id
      from (
        select r.orden_id
        union all select d.orden_id from public.retencion_documentos d
          where d.id = r.documento_id and d.empresa_id = r.empresa_id
        union all select ro.orden_id from public.retencion_documento_origenes ro
          join public.retencion_documentos d on d.id = ro.documento_id
          where d.id = r.documento_id and d.empresa_id = r.empresa_id
      ) x
    ) v on true
    left join public.ordenes o on o.id = v.orden_id
    left join public.proveedores p on p.id = o.proveedor_id
    where r.empresa_id = 'empresa-golden-touch' and coalesce(r.monto_bs, 0) > 0
      and public.es_reintegro_fiscal_servicio_gt(v.orden_id, r.datos)
      and (p_retenciones or not public.reintegro_es_documento_fuera_de_compras(r.documento_id, r.empresa_id, r.orden_id));
end;
$$;
revoke all on function public.listar_reintegros_fiscales_gt(boolean) from public, anon;
grant execute on function public.listar_reintegros_fiscales_gt(boolean) to authenticated;

create or replace function public.listar_reintegros_fiscales_desde_compras()
returns table (id uuid, created_at timestamptz, registro jsonb)
language sql stable set search_path = '' as $$
  select * from public.listar_reintegros_fiscales_gt(false);
$$;

create or replace function public.compras_contar_reintegros_fiscales()
returns bigint language sql stable set search_path = '' as $$
  select count(*)
  from public.reporte_reintegros_gestion(date '1900-01-01',
    (now() at time zone 'America/Caracas')::date, false) r
  where r.origen = 'Retenciones' and r.estado = 'Pendiente';
$$;
revoke all on function public.compras_contar_reintegros_fiscales() from public, anon;
grant execute on function public.compras_contar_reintegros_fiscales() to authenticated;

notify pgrst, 'reload schema';
