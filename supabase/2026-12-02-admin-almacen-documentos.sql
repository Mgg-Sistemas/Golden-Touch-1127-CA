begin;

insert into storage.buckets (id, name, public)
values ('admin-documentos', 'admin-documentos', false)
on conflict (id) do nothing;

drop policy if exists admin_doc_obj_leer on storage.objects;
create policy admin_doc_obj_leer on storage.objects for select to authenticated
using (bucket_id = 'admin-documentos' and (
  (select public.puede_leer('administracion'))
  or (select public.puede('administracion'))
));

drop policy if exists admin_doc_obj_subir on storage.objects;
create policy admin_doc_obj_subir on storage.objects for insert to authenticated
with check (bucket_id = 'admin-documentos' and (select public.puede('administracion')));

drop policy if exists admin_doc_obj_editar on storage.objects;
create policy admin_doc_obj_editar on storage.objects for update to authenticated
using (bucket_id = 'admin-documentos' and (select public.puede('administracion')))
with check (bucket_id = 'admin-documentos' and (select public.puede('administracion')));

drop policy if exists admin_doc_obj_borrar on storage.objects;
create policy admin_doc_obj_borrar on storage.objects for delete to authenticated
using (bucket_id = 'admin-documentos' and (select public.puede('administracion')));

commit;
