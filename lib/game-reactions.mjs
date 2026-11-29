import { reactionsConfig } from './reactions-config.mjs';

const choices = [
    ['again', '🎮', 'Ещё раунд!', 'One more round!', '¡Otra ronda!'],
    ['idea', '💡', 'Крутая идея!', 'Great idea!', '¡Qué buena idea!'],
    ['art', '🎨', 'Красиво!', 'Looks great!', '¡Qué bonito!'],
    ['funny', '😄', 'Развеселило!', 'Made me laugh!', '¡Me hizo reír!'],
    ['wow', '✨', 'Вот это да!', 'Wow!', '¡Guau!']
];

const messages = {
    ru: ['Какая игра?', 'Загрузка реакций…', 'Войти через GitHub', 'Не удалось загрузить реакции. Попробуй обновить страницу.', 'Не удалось сохранить реакцию. Попробуй ещё раз.'],
    en: ['How was the game?', 'Loading reactions…', 'Sign in with GitHub', 'Could not load reactions. Try refreshing.', 'Could not save your reaction. Try again.'],
    es: ['¿Qué te pareció el juego?', 'Cargando reacciones…', 'Entrar con GitHub', 'No se pudieron cargar las reacciones. Recarga la página.', 'No se pudo guardar la reacción. Inténtalo de nuevo.']
};

let connection;
const rerender = new WeakMap();

function connect() {
    connection ??= import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm')
        .then(({ createClient }) => createClient(reactionsConfig.url, reactionsConfig.publishableKey, {
            auth: { flowType: 'pkce' }
        }));
    return connection;
}

async function mount(gameId, panel, heading, list, status, compact = false) {
    if (!/^[a-z0-9]{6}$/.test(gameId) || !reactionsConfig.url || !reactionsConfig.publishableKey) return;
    if (!panel || !panel.hidden) return;
    const language = () => document.documentElement.lang;
    const copy = () => messages[language()] || messages.ru;
    const buttons = new Map();
    panel.hidden = false;
    let statusMessage = 1;
    function translateStatus() {
        if (heading) heading.textContent = copy()[0];
        status.textContent = copy()[statusMessage] || '';
    }
    rerender.set(panel, translateStatus);
    translateStatus();

    try {
        const client = await connect();
        const sessionResult = await client.auth.getSession();
        if (sessionResult.error) throw sessionResult.error;
        const signedIn = Boolean(sessionResult.data.session);
        let state;
        let busy = false;

        async function refresh() {
            const { data, error } = await client.rpc('read_game_reactions', { p_game_id: gameId });
            if (error) throw error;
            state = data;
            render();
        }

        function render() {
            const locale = language();
            translateStatus();
            for (const [id, emoji, ru, en, es] of choices) {
                const button = buttons.get(id);
                const label = locale === 'en' ? en : locale === 'es' ? es : ru;
                const count = state.counts[id] || 0;
                button.textContent = compact ? emoji + ' ' + count : emoji + ' ' + label + ' ' + count;
                if (compact) {
                    button.setAttribute('aria-label', label + ' ' + count);
                    button.title = signedIn ? label : label + ' · ' + copy()[2];
                }
                button.setAttribute('aria-pressed', String(state.mine === id));
                button.disabled = busy;
                if (!signedIn && !compact) button.title = copy()[2];
            }
        }

        for (const [id] of choices) {
            const button = document.createElement('button');
            button.type = 'button';
            buttons.set(id, button);
            button.addEventListener('click', async () => {
                if (busy) return;
                busy = true;
                statusMessage = null;
                render();
                try {
                    if (!signedIn) {
                        const redirectTo = new URL('./play.html', location.href);
                        redirectTo.searchParams.set('id', gameId);
                        const { error } = await client.auth.signInWithOAuth({
                            provider: 'github', options: { redirectTo: redirectTo.href }
                        });
                        if (error) throw error;
                    } else {
                        const { error } = await client.rpc('set_game_reaction', {
                            p_game_id: gameId, p_reaction: state.mine === id ? null : id
                        });
                        if (error) throw error;
                        await refresh();
                    }
                } catch {
                    statusMessage = 4;
                } finally {
                    busy = false;
                    render();
                }
            });
        }

        await refresh();
        list.append(...buttons.values());
        statusMessage = signedIn || compact ? null : 2;
        rerender.set(panel, render);
        render();
    } catch {
        statusMessage = 3;
        translateStatus();
    }
}

window.addEventListener('pgz:published-game-ready', event => {
    void mount(event.detail.id, document.getElementById('gameReactions'),
        document.getElementById('gameReactionsTitle'), document.getElementById('gameReactionsChoices'),
        document.getElementById('gameReactionsStatus'));
});

function translatePanels() {
    document.querySelectorAll('#gameReactions, .startup-reactions').forEach(panel => rerender.get(panel)?.());
}

window.addEventListener('pgz:langchange', translatePanels);
if (window.PGZI18n) window.PGZI18n.init().then(translatePanels).catch(() => {});

const track = document.getElementById('featuredTrack');
if (track && reactionsConfig.url && reactionsConfig.publishableKey) {
    const initialized = new WeakSet();
    const visible = new IntersectionObserver(entries => {
        for (const { target, isIntersecting } of entries) {
            if (!isIntersecting) continue;
            visible.unobserve(target);
            if (initialized.has(target) || target.parentElement !== track) continue;
            initialized.add(target);

            const panel = document.createElement('div');
            panel.className = 'startup-reactions';
            panel.hidden = true;
            const list = document.createElement('div');
            list.className = 'startup-reactions__choices';
            const status = document.createElement('p');
            status.setAttribute('role', 'status');
            panel.append(list, status);
            target.append(panel);
            void mount(target.dataset.reactionGame, panel, null, list, status, true);
        }
    });
    function observeCards() {
        for (const card of track.children) {
            if (card.dataset.reactionGame && !initialized.has(card)) visible.observe(card);
        }
    }
    new MutationObserver(records => {
        for (const record of records) {
            for (const card of record.removedNodes) {
                if (card instanceof HTMLElement && card.parentElement !== track) visible.unobserve(card);
            }
        }
        observeCards();
    }).observe(track, { childList: true });
    observeCards();
}
