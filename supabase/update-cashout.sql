alter table calls add column if not exists target numeric;

create or replace function pr_history(pid bigint) returns json language sql as $$
  select coalesce(json_agg(t),'[]') from (select id,market_id,side,question,outcome,price,stake,payout,status,target,
    (extract(epoch from created_at)*1000)::bigint as at from calls where player_id=pid order by id desc limit 60) t $$;

create or replace function pr_target(p_id bigint,p_target numeric) returns json language sql as $$
  update calls set target=p_target where id=p_id returning json_build_object('ok',true) $$;

create or replace function pr_call(p_user text,p_hash text,p_id bigint) returns json language sql as $$
  select coalesce((select row_to_json(c) from calls c join players p on p.id=c.player_id
    where p.username=p_user and p.secret_hash=p_hash and c.id=p_id and c.status='open'),
    json_build_object('error','This call is already closed')) $$;

-- Selling below 95% of the stake counts as a loss, so cashing out cannot protect a streak.
create or replace function pr_sell(p_user text,p_hash text,p_id bigint,p_value bigint) returns json language plpgsql as $$
declare p players; c calls;
begin
  select * into p from players where username=p_user and secret_hash=p_hash for update;
  if not found then return json_build_object('error','Please log in again'); end if;
  update calls set status='sold',payout=p_value,settled_at=now() where id=p_id and player_id=p.id and status='open' returning * into c;
  if not found then return json_build_object('error','This call is already closed'); end if;
  update players set bal=bal+p_value, calls=calls-1, xp=greatest(0,xp-100),
    losses=losses+case when p_value<c.stake*0.95 then 1 else 0 end,
    streak=case when p_value<c.stake*0.95 then 0 else streak end where id=p.id;
  return json_build_object('ok',true,'value',p_value);
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant usage on schema public to service_role;
grant select, insert, update, delete on public.players, public.calls to service_role;
grant usage, select on all sequences in schema public to service_role;

create or replace function pr_due() returns json language sql as $$
  with due as (select distinct market_id, min(checked_at) m from calls where status='open'
      and (checked_at is null or checked_at<now()-interval '30 seconds') group by market_id order by m nulls first limit 8),
  upd as (update calls set checked_at=now() where status='open' and market_id in (select market_id from due) returning market_id)
  select coalesce(json_agg(distinct market_id),'[]') from upd $$;
