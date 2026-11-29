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

async function mount(gameId) {
    if (!/^[a-z0-9]{6}$/.test(gameId) || !reactionsConfig.url || !reactionsConfig.publishableKey) return;
    const panel = document.getElementById('gameReactions');
    if (!panel || !panel.hidden) return;
    const heading = document.getElementById('gameReactionsTitle');
    const status = document.getElementById('gameReactionsStatus');
    const list = document.getElementById('gameReactionsChoices');
    const language = () => document.documentElement.lang;
    const copy = () => messages[language()] || messages.ru;
    const buttons = new Map();
    panel.hidden = false;
    heading.textContent = copy()[0];
    status.textContent = copy()[1];

    try {
        const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm');
        const client = createClient(reactionsConfig.url, reactionsConfig.publishableKey, {
            auth: { flowType: 'pkce' }
        });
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
            heading.textContent = copy()[0];
            for (const [id, emoji, ru, en, es] of choices) {
                const button = buttons.get(id);
                const label = locale === 'en' ? en : locale === 'es' ? es : ru;
                button.textContent = emoji + ' ' + label + ' ' + (state.counts[id] || 0);
                button.setAttribute('aria-pressed', String(state.mine === id));
                button.disabled = busy;
                if (!signedIn) button.title = copy()[2];
            }
        }

        for (const [id] of choices) {
            const button = document.createElement('button');
            button.type = 'button';
            buttons.set(id, button);
            button.addEventListener('click', async () => {
                if (busy) return;
                busy = true;
                render();
                status.textContent = '';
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
                    status.textContent = copy()[4];
                } finally {
                    busy = false;
                    render();
                }
            });
        }

        await refresh();
        list.append(...buttons.values());
        status.textContent = signedIn ? '' : copy()[2];
        window.addEventListener('pgz:langchange', () => {
            render();
            status.textContent = signedIn ? '' : copy()[2];
        });
    } catch {
        status.textContent = copy()[3];
    }
}

window.addEventListener('pgz:published-game-ready', event => {
    void mount(event.detail.id);
});
