import type { RouteCtx } from './types';
import type { TelegramUpdate } from '../types';
import { createClient } from '@supabase/supabase-js';
import { sendTelegramMessage } from '../senders';

export async function handleTelegramWebhook(rc: RouteCtx): Promise<Response | null> {
    const { request, pathname, env } = rc;
        // --- Telegram Webhook ---
        if (pathname === '/api/telegram-webhook' && request.method === 'POST') {
            try {
                const update = await request.json() as TelegramUpdate;
                if (update.message && update.message.text && update.message.chat && update.message.chat.id) {
                    const text = update.message.text.trim();
                    const chatId = update.message.chat.id.toString();

                    if (text.startsWith('/start')) {
                        const parts = text.split(/\s+/);
                        if (parts.length < 2) {
                            await sendTelegramMessage(chatId, "¡Hola! Para vincular tu cuenta y recibir alertas automatizadas, envíame tu correo registrado escribiendo el comando:\n\n`/start tu_correo@gmail.com`", env);
                        } else {
                            const email = (parts[1] ?? '').toLowerCase();
                            const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                            const { data: user, error: qErr } = await supabase.from('users').select('email').eq('email', email).maybeSingle();

                            if (qErr || !user) {
                                await sendTelegramMessage(chatId, `❌ No he encontrado ninguna cuenta con el email *${email}*. Regístrate primero en la web.`, env);
                            } else {
                                const { error: uErr } = await supabase.from('users').update({ telegram_chat_id: chatId }).eq('email', email);
                                if (uErr) {
                                    await sendTelegramMessage(chatId, "❌ Hubo un error al vincular tu cuenta. Inténtalo de nuevo más tarde.", env);
                                } else {
                                    await sendTelegramMessage(chatId, "✅ ¡Cuenta vinculada con éxito! A partir de ahora recibirás aquí tus alertas y previsiones meteorológicas diarias.", env);
                                }
                            }
                        }
                    }
                }
                return new Response("OK", { status: 200 }); // Siempre devolver 200 en webhooks de Telegram
            } catch (err) {
                console.error("Webhook error: ", err);
                return new Response("OK", { status: 200 });
            }
        }

    return null;
}
