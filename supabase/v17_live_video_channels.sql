-- V17: live test video runs over private Realtime channels named live:*. Only logged-in family accounts may listen or send.
create policy "family can listen to live channels" on realtime.messages for select to authenticated
  using (realtime.topic() like 'live:%' and public.my_role() is not null);
create policy "family can send on live channels" on realtime.messages for insert to authenticated
  with check (realtime.topic() like 'live:%' and public.my_role() is not null);
