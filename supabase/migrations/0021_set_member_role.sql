-- 0021: second admin. A member's role changes ONLY through set_member_role() (never by a direct update from the browser),
-- and only the creator of a family can delete it.

-- ---------- No direct role changes ----------

-- Nothing in the app updates family_members directly; the only legitimate change is a role change by the function below.
drop policy members_update on public.family_members;

-- Belt and braces: family_id and user_id never change; the role only while set_member_role() runs
-- (it sets app.set_role for its own transaction, like app.reassign in 0018).
create function public.family_members_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.family_id <> old.family_id or new.user_id <> old.user_id then
    raise exception 'forbidden';
  end if;
  if new.role <> old.role and coalesce(current_setting('app.set_role', true), '') <> 'on' then
    raise exception 'forbidden';
  end if;
  return new;
end;
$$;

create trigger family_members_guard before update on public.family_members
  for each row execute function public.family_members_guard();

-- ---------- set_member_role ----------

-- Makes a member an admin or takes the admin role away. Errors (the message is the code the app shows):
--   forbidden         the caller is not an admin of this family
--   bad_role          new_role is neither 'admin' nor 'member'
--   not_member        target is not a member of this family
--   creator_protected the creator of the family cannot be demoted by someone else
--   last_admin        the family would be left without an admin
-- Demoting gives the same defaults as a new member (calendar, todo, notes = write; kitchen only through the matrix);
-- permissions that already exist are kept.
create function public.set_member_role(fid uuid, target uuid, new_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old_role text;
  creator uuid;
begin
  if auth.uid() is null or not public.is_family_admin(fid) then
    raise exception 'forbidden';
  end if;
  if new_role is null or new_role not in ('admin', 'member') then
    raise exception 'bad_role';
  end if;

  -- Lock the admins and the target in one fixed order (two admins demoting each other at the same time
  -- are serialized instead of leaving the family without an admin), then check the caller again.
  perform 1 from public.family_members
  where family_id = fid and (role = 'admin' or user_id = target)
  order by user_id
  for update;

  if not exists (
    select 1 from public.family_members where family_id = fid and user_id = auth.uid() and role = 'admin'
  ) then
    raise exception 'forbidden';
  end if;

  select m.role into old_role from public.family_members m where m.family_id = fid and m.user_id = target;
  if not found then
    raise exception 'not_member';
  end if;
  if old_role = new_role then
    return; -- nothing to change
  end if;

  if new_role = 'member' then
    select f.created_by into creator from public.families f where f.id = fid;
    if target = creator and target <> auth.uid() then
      raise exception 'creator_protected';
    end if;
    if not exists (
      select 1 from public.family_members where family_id = fid and role = 'admin' and user_id <> target
    ) then
      raise exception 'last_admin';
    end if;
    -- same defaults as default_member_permissions() (0018) gives a new member
    insert into public.module_permissions (family_id, user_id, module, access)
    select fid, target, m, 'write' from unnest(array['calendar', 'todo', 'notes']) as m
    on conflict do nothing;
  end if;

  perform set_config('app.set_role', 'on', true); -- lets the guard accept the role change (this transaction only)
  update public.family_members set role = new_role where family_id = fid and user_id = target;
  perform set_config('app.set_role', 'off', true);
end;
$$;

revoke execute on function public.set_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.set_member_role(uuid, uuid, text) to authenticated;

-- ---------- Only the creator deletes the family ----------

-- Deleting a family removes everything in it. A second admin must not be able to do that.
-- (The app never deletes families; this only closes the API.)
drop policy families_delete on public.families;
create policy families_delete on public.families for delete
  using (created_by = auth.uid() and public.is_family_admin(id));
