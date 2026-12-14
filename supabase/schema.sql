-- Run once in Supabase: SQL Editor > New query > paste > Run
create table players(
  id bigserial primary key, username text unique not null check (username ~ '^[a-z0-9_]{3,16}$'),
  name text not null, secret_hash text not null, ip_hash text,
  bal bigint not null default 3000, last_grant timestamptz not null default now(),
  xp int not null default 0, calls int not null default 0, wins int not null default 0, losses int not null default 0,
  streak int not null default 0, best_streak int not null default 0,
  earned bigint not null default 0, best_price numeric, created_at timestamptz not null default now());
create table calls(
  id bigserial primary key, player_id bigint not null references players(id) on delete cascade,
  market_id text not null, side int not null, question text not null, outcome text not null,
  price numeric not null, stake bigint not null, payout bigint not null, status text not null default 'open',
  created_at timestamptz not null default now(), settled_at timestamptz, checked_at timestamptz);
create unique index one_open on calls(player_id, market_id) where status='open';
create index on calls(status, checked_at);
alter table players enable row level security;
alter table calls enable row level security;

create function pr_public(p players) returns json language sql as $$
  select json_build_object('username',p.username,'name',p.name,'xp',p.xp,'calls',p.calls,'wins',p.wins,'losses',p.losses,
    'streak',p.streak,'best_streak',p.best_streak,'earned',p.earned,'best_price',p.best_price,'joined',p.created_at) $$;

create function pr_history(pid bigint) returns json language sql as $$
  select coalesce(json_agg(t),'[]') from (select id,market_id,question,outcome,price,stake,payout,status,
    (extract(epoch from created_at)*1000)::bigint as at from calls where player_id=pid order by id desc limit 60) t $$;

create function pr_register(p_user text,p_name text,p_hash text,p_ip text) returns json language plpgsql as $$
begin
  if (select count(*) from players where ip_hash=p_ip and created_at>now()-interval '1 day')>=5 then
    return json_build_object('error','Too many new accounts from this network today'); end if;
  insert into players(username,name,secret_hash,ip_hash) values(p_user,p_name,p_hash,p_ip);
  return json_build_object('ok',true);
exception when unique_violation then return json_build_object('error','Username already taken');
end $$;

create function pr_me(p_user text,p_hash text) returns json language plpgsql as $$
declare p players;
begin
  select * into p from players where username=p_user and secret_hash=p_hash for update;
  if not found then return json_build_object('error','Wrong username or secret key'); end if;
  if now()-p.last_grant>=interval '24 hours' then
    update players set bal=bal+3000,last_grant=now() where id=p.id returning * into p; end if;
  return json_build_object('player',pr_public(p),'bal',p.bal,
    'next',(extract(epoch from p.last_grant+interval '24 hours')*1000)::bigint,'history',pr_history(p.id));
end $$;

create function pr_predict(p_user text,p_hash text,p_market text,p_side int,p_q text,p_outcome text,p_price numeric,p_stake bigint)
returns json language plpgsql as $$
declare p players; c calls;
begin
  select * into p from players where username=p_user and secret_hash=p_hash for update;
  if not found then return json_build_object('error','Please log in again'); end if;
  if p_stake<10 or p_stake>p.bal then return json_build_object('error','Not enough PRED'); end if;
  insert into calls(player_id,market_id,side,question,outcome,price,stake,payout)
    values(p.id,p_market,p_side,p_q,p_outcome,p_price,p_stake,floor(p_stake/p_price)) returning * into c;
  update players set bal=bal-p_stake,xp=xp+100,calls=calls+1 where id=p.id;
  return json_build_object('call',json_build_object('id',c.id,'question',c.question,'outcome',c.outcome,'price',c.price,
    'stake',c.stake,'payout',c.payout,'status',c.status,'at',(extract(epoch from c.created_at)*1000)::bigint));
exception when unique_violation then return json_build_object('error','You already have an open call on this market');
end $$;

create function pr_due() returns json language sql as $$
  with due as (select distinct market_id, min(checked_at) m from calls where status='open'
      and (checked_at is null or checked_at<now()-interval '30 seconds') group by market_id order by m nulls first limit 8),
  upd as (update calls set checked_at=now() where status='open' and market_id in (select market_id from due) returning market_id)
  select coalesce(json_agg(distinct market_id),'[]') from upd $$;

-- p_winner: winning side index, or -1 to refund
create function pr_settle(p_market text,p_winner int) returns json language plpgsql as $$
declare c calls;
begin
  for c in update calls set status=case when p_winner<0 then 'refunded' when side=p_winner then 'won' else 'lost' end, settled_at=now()
    where market_id=p_market and status='open' returning * loop
    if c.status='won' then update players set bal=bal+c.payout,earned=earned+c.payout,wins=wins+1,xp=xp+250,streak=streak+1,
      best_streak=greatest(best_streak,streak+1),best_price=least(coalesce(best_price,1),c.price) where id=c.player_id;
    elsif c.status='lost' then update players set losses=losses+1,streak=0 where id=c.player_id;
    else update players set bal=bal+c.stake where id=c.player_id; end if;
  end loop;
  return json_build_object('ok',true);
end $$;

create function pr_board(p_kind text) returns json language sql as $$
  with s as (
    select username,name, case p_kind
      when 'top' then wins::numeric
      when 'accuracy' then case when wins+losses>=5 then round(100.0*wins/(wins+losses)) else 0 end
      when 'streak' then best_streak when 'most' then calls
      when 'weekly' then (select coalesce(sum(payout),0) from calls c where c.player_id=p.id and c.status='won' and c.settled_at>now()-interval '7 days')
      else earned end as score from players p)
  select coalesce(json_agg(t),'[]') from (select * from s where score>0 order by score desc, username limit 50) t $$;

create function pr_profile(p_user text) returns json language sql as $$
  select coalesce((select json_build_object('player',pr_public(p),'history',pr_history(p.id)) from players p where username=p_user),
    json_build_object('error','Player not found')) $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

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
