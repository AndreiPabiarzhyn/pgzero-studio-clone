-- Run once in the Supabase SQL editor.
create table public.game_reactions (
    game_id text not null check (game_id ~ '^[a-z0-9]{6}$'),
    user_id uuid not null references auth.users(id) on delete cascade,
    reaction text not null check (reaction in ('again', 'idea', 'art', 'funny', 'wow')),
    primary key (game_id, user_id)
);
alter table public.game_reactions enable row level security;
revoke all on public.game_reactions from public, anon, authenticated;

create function public.read_game_reactions(p_game_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
    select jsonb_build_object(
        'counts', coalesce((
            select jsonb_object_agg(reaction, total)
            from (
                select reaction, count(*) as total
                from public.game_reactions
                where game_id = p_game_id
                group by reaction
            ) as totals
        ), '{}'::jsonb),
        'mine', (
            select reaction from public.game_reactions
            where game_id = p_game_id and user_id = auth.uid()
        )
    );
$$;

create function public.set_game_reaction(p_game_id text, p_reaction text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    voter uuid := auth.uid();
begin
    if voter is null then
        raise exception 'Sign in to react' using errcode = '42501';
    end if;

    if p_game_id is null or p_game_id !~ '^[a-z0-9]{6}$' then
        raise exception 'Invalid game ID' using errcode = '22023';
    end if;

    if p_reaction is null then
        delete from public.game_reactions
        where game_id = p_game_id and user_id = voter;
    else
        insert into public.game_reactions (game_id, user_id, reaction)
        values (p_game_id, voter, p_reaction)
        on conflict (game_id, user_id)
        do update set reaction = excluded.reaction;
    end if;
end;
$$;

revoke all on function public.read_game_reactions(text) from public;
grant execute on function public.read_game_reactions(text) to anon, authenticated;
revoke all on function public.set_game_reaction(text, text) from public, anon;
grant execute on function public.set_game_reaction(text, text) to authenticated;
