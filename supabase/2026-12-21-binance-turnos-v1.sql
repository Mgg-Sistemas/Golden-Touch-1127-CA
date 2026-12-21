create schema if not exists tasa_binance_interna;
revoke all on schema tasa_binance_interna from public, anon, authenticated, service_role;
create or replace function tasa_binance_interna.solicitar()
returns void language sql set search_path = ''
as $$ select public.cron_tasa_binance_p2p(); $$;

select cron.schedule('tasa-binance-3-al-dia', '0 12,16,20 * * *',
  'select public.cron_tasa_binance_p2p();');

-- Activo compartido Binance v1. Aplica después del adaptador del producto.
create or replace function tasa_binance_interna.turnos(dia date)
returns table (hora integer, inicio timestamptz, guardada timestamptz)
language sql stable set search_path = ''
as $$
  select turno.hora, turno.inicio, muestra.at
  from (
    select h as hora, (dia + make_time(h, 0, 0)) at time zone 'America/Caracas' as inicio
    from (values (8), (12), (16)) as horas(h)
  ) turno
  left join lateral (
    select s.at
    from public.tasa_snapshot s
    where s.par = 'USDT_VES' and s.fuente = 'binance_p2p'
      and s.at >= turno.inicio and s.at < turno.inicio + interval '58 minutes'
    order by s.at
    limit 1
  ) muestra on true
  order by turno.hora;
$$;

create or replace function tasa_binance_interna.reintentar()
returns void language plpgsql set search_path = ''
as $$
declare
  momento timestamptz := statement_timestamp();
begin
  if exists (
    select 1
    from tasa_binance_interna.turnos((momento at time zone 'America/Caracas')::date) t
    where t.guardada is null
      and momento >= t.inicio + interval '3 minutes'
      and momento < t.inicio + interval '56 minutes'
  ) then
    perform tasa_binance_interna.solicitar();
  end if;
end;
$$;

revoke all on all functions in schema tasa_binance_interna from public, anon, authenticated, service_role;
select cron.schedule('tasa-binance-reintentos', '3,7,12,20,35,55 12,16,20 * * *',
  'select tasa_binance_interna.reintentar();');
