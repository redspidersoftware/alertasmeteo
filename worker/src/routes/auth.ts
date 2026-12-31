import type { RouteCtx } from './types';
import type { EmailBody, LoginBody } from '../types';
import { LOGIN_FAIL_USER_PREFIX, LOGIN_FAIL_IP_PREFIX, loginLockMinutes, requireSessionSecret, timingSafeEqualStr, verifyPassword, clearLoginFailures, PASS_HASH_PREFIX, hashPassword, createSessionToken, SESSION_TTL_SECONDS, registerLoginFailure, LOGIN_MAX_USER_FAILS, LOGIN_MAX_IP_FAILS, sleep, LOGIN_FAIL_DELAY_MS, SESSION_NOT_BEFORE_KEY } from '../auth';
import { cfgSet } from '../config';
import { createClient } from '@supabase/supabase-js';
import { getLoginHtml } from '../pages/login';
import { getMailTransport, maPage, maEscape, maButton } from '../emails';
import { log } from '../log';
import { errMsg } from '../errors';
import { appUrl } from '../origins';

export async function handleAuthRoutes(rc: RouteCtx): Promise<Response | null> {
    const { request, pathname, env, origin, corsHeaders } = rc;
        // --- Custom recovery email endpoint ---
        if (pathname === '/api/send-recovery-email' && request.method === 'POST') {
            try {
                const body = await request.json() as EmailBody;
                const { email } = body;
                if (!email) {
                    return new Response(JSON.stringify({ success: false, message: 'Email is required' }), {
                        status: 400,
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                
                // Check if user exists first to prevent auth.admin errors and protect privacy
                const { data: { users }, error: listError } = await supabase.auth.admin.listUsers();
                if (listError) {
                    return new Response(JSON.stringify({ success: false, message: `Failed to check user existence: ${listError.message}` }), {
                        status: 500,
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

                const userExists = users.some(u => u.email?.toLowerCase() === email.toLowerCase());
                if (!userExists) {
                    // Return success true even if user doesn't exist for security reasons (avoid enumeration)
                    return new Response(JSON.stringify({ success: true, message: 'Recovery email sent if the user exists.' }), {
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

                // Generate recovery link
                const { data, error } = await supabase.auth.admin.generateLink({
                    type: 'recovery',
                    email: email,
                    options: {
                        redirectTo: appUrl(env) + '/'
                    }
                });

                if (error) {
                    return new Response(JSON.stringify({ success: false, message: error.message }), {
                        status: 500,
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

                const recoveryLink = data.properties.action_link;

                // Send premium email using Gmail SMTP
                const transporter = getMailTransport(env);

                const emailHtml = maPage('Restablecer contraseña', `
                    <div style="text-align:center;margin:4px 0 18px;">
                        <span style="display:inline-block;width:52px;height:52px;line-height:52px;border-radius:50%;background:linear-gradient(135deg,#003f87,#2563eb);color:#ffffff;font-size:24px;text-align:center;">🔑</span>
                    </div>
                    <h1 class="ma-h1" style="margin:0 0 14px;font-size:24px;font-weight:700;color:#1e293b;letter-spacing:-0.5px;text-align:center;">Restablecer contraseña</h1>
                    <p style="margin:0 0 16px;font-size:15px;color:#1e293b;line-height:1.65;">Hola,</p>
                    <p style="margin:0 0 8px;font-size:15px;color:#1e293b;line-height:1.65;">Recibimos una solicitud para restablecer la contraseña de tu cuenta asociada al correo <strong>${maEscape(email)}</strong>. Puedes cambiar tu contraseña haciendo clic en el botón de abajo:</p>
                    ${maButton(recoveryLink, 'Restablecer contraseña')}
                    <p style="margin:16px 0 0;font-size:13.5px;color:#64748b;line-height:1.6;">Este enlace de restablecimiento es de un solo uso y caducará en 1 hora.</p>
                    <div style="margin-top:18px;background:#fffbeb;border-left:3px solid #f59e0b;border-radius:0 10px 10px 0;padding:14px 16px;">
                        <p style="margin:0;font-size:13.5px;color:#92400e;line-height:1.6;">Si tú no has solicitado este cambio, puedes ignorar este correo de forma segura. Tu contraseña seguirá siendo la misma.</p>
                    </div>
                `, { appUrl: appUrl(env) + '/' })

                await transporter.sendMail({
                    from: `"MeteoAlerta" <${env.GMAIL_USER}>`,
                    to: email,
                    subject: `🔑 Restablecer contraseña - MeteoAlerta`,
                    html: emailHtml,
                    text: `Hola,\n\nRecibimos una solicitud para restablecer la contraseña de tu cuenta asociada al correo ${email}. Puedes cambiar tu contraseña haciendo clic en el siguiente enlace:\n\n${recoveryLink}\n\nEste enlace de restablecimiento es de un solo uso y caducará en 1 hora.\n\nSi tú no has solicitado este cambio, puedes ignorar este correo de forma segura.\n\n© 2026 MeteoAlerta.`
                });

                return new Response(JSON.stringify({ success: true, message: 'Recovery email sent successfully' }), {
                    headers: {
                        'Content-Type': 'application/json',
                        ...corsHeaders
                    }
                });

            } catch (err) {
                return new Response(JSON.stringify({ success: false, message: errMsg(err) }), {
                    status: 500,
                    headers: {
                        'Content-Type': 'application/json',
                        ...corsHeaders
                    }
                });
            }
        }

        // --- Login page / API ---
        if (pathname === '/login') {
            if (request.method === 'POST') {
                let username = '';
                let password = '';

                const contentType = request.headers.get('Content-Type') || '';
                if (contentType.includes('application/json')) {
                    try {
                        const body = await request.json() as LoginBody;
                        username = body.username || '';
                        password = body.password || '';
                    } catch (_e) {}
                } else {
                    try {
                        const body = await request.formData();
                        username = body.get('username')?.toString() || '';
                        password = body.get('password')?.toString() || '';
                    } catch (_e) {}
                }

                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                const wantsJson = (request.headers.get('Accept') || '').includes('application/json') || contentType.includes('application/json');
                const ip = (request.headers.get('CF-Connecting-IP') || 'desconocida').slice(0, 64);
                const failKeys: [string, string] = [
                    (LOGIN_FAIL_USER_PREFIX + (username || 'anon').toLowerCase()).slice(0, 96),
                    (LOGIN_FAIL_IP_PREFIX + ip.replace(/[^0-9a-z.:[\]-]/gi, '')).slice(0, 96),
                ];

                // Rate-limit persistente: bloqueo tras N fallos (por usuario y por IP)
                const lockedMinutes = await loginLockMinutes(supabase, failKeys);
                if (lockedMinutes > 0) {
                    log.warn('auth', 'login blocked by rate limit', { user: username, ip, lockedMinutes });
                    const msg = `Demasiados intentos fallidos. Inténtalo de nuevo en ${lockedMinutes} minuto(s).`;
                    if (wantsJson) {
                        return new Response(JSON.stringify({ success: false, message: msg }), {
                            status: 429,
                            headers: { 'Content-Type': 'application/json', 'Retry-After': String(lockedMinutes * 60), ...corsHeaders }
                        });
                    }
                    return new Response(getLoginHtml(msg), { status: 429, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
                }

                const { data: rows } = await supabase
                    .from('app_config')
                    .select('key, value')
                    .in('key', ['dashboard_user', 'dashboard_pass']);

                const storedUser = rows?.find(r => r.key === 'dashboard_user')?.value;
                const storedPass = rows?.find(r => r.key === 'dashboard_pass')?.value;
                const cleanUser = typeof storedUser === 'string' ? storedUser.replace(/^"|"$/g, '') : '';
                const cleanPass = typeof storedPass === 'string' ? storedPass.replace(/^"|"$/g, '') : '';

                // Sin credenciales guardadas no hay login posible (antes, dos
                // cadenas vacías validaban). Comparaciones en tiempo constante.
                if (cleanUser && cleanPass) {
                    const secret = requireSessionSecret(env);
                    const userOk = timingSafeEqualStr(username, cleanUser);
                    const passOk = await verifyPassword(password, cleanPass, secret);

                    if (userOk && passOk) {
                        await clearLoginFailures(supabase, failKeys);
                        await supabase.from('app_config').update({ updated_at: new Date().toISOString() }).in('key', ['dashboard_user', 'dashboard_pass']);

                        // Auto-migración: si la contraseña seguía en claro, se guarda el hash
                        if (!cleanPass.startsWith(PASS_HASH_PREFIX)) {
                            const hashed = await hashPassword(password, secret);
                            await cfgSet(supabase, 'dashboard_pass', hashed, 'Hash HMAC-SHA256 con salt de la contraseña del dashboard (migrado desde valor en claro)');
                            log.info('auth', 'dashboard_pass migrado de claro a hash');
                        }

                        const { token, expiresAt } = await createSessionToken(username, secret);
                        // SameSite=None is required for cross-site cookie usage
                        const cookie = `session=${encodeURIComponent(username + ':' + token)}; HttpOnly; Secure; SameSite=None; Max-Age=${SESSION_TTL_SECONDS}; Path=/`;

                        if (wantsJson) {
                            return new Response(JSON.stringify({ success: true, token: `${username}:${token}`, expiresAt, message: 'Logged in successfully' }), {
                                status: 200,
                                headers: {
                                    'Content-Type': 'application/json',
                                    'Set-Cookie': cookie,
                                    ...corsHeaders
                                }
                            });
                        }

                        return new Response(null, { status: 302, headers: { 'Location': '/', 'Set-Cookie': cookie } });
                    }
                }

                // Fallo: contadores por usuario e IP + retardo para frenar fuerza bruta
                await Promise.all([
                    registerLoginFailure(supabase, failKeys[0], LOGIN_MAX_USER_FAILS),
                    registerLoginFailure(supabase, failKeys[1], LOGIN_MAX_IP_FAILS),
                ]);
                await sleep(LOGIN_FAIL_DELAY_MS);

                if (wantsJson) {
                    return new Response(JSON.stringify({ success: false, message: 'Usuario o contraseña incorrectos' }), {
                        status: 401,
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

                return new Response(getLoginHtml('Usuario o contraseña incorrectos'), { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
            }

            return new Response(getLoginHtml(''), { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }

        // --- Logout ---
        if (pathname === '/logout') {
            // Revocación global: cualquier token emitido antes de este instante
            // deja de valer (el resto de sesiones abiertas se cierran también).
            try {
                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                await cfgSet(supabase, SESSION_NOT_BEFORE_KEY, String(Math.floor(Date.now() / 1000)), 'Sesiones emitidas antes de esta fecha se consideran revocadas (logout)');
            } catch (e) {
                log.warn('auth', 'logout revocation failed', { error: errMsg(e) });
            }
            const cookie = 'session=; HttpOnly; Secure; SameSite=None; Max-Age=0; Path=/';
            if (origin !== '*') {
                return new Response(JSON.stringify({ success: true }), {
                    status: 200,
                    headers: {
                        'Content-Type': 'application/json',
                        'Set-Cookie': cookie,
                        ...corsHeaders
                    }
                });
            }
            return new Response(null, { status: 302, headers: { 'Location': '/login', 'Set-Cookie': cookie } });
        }

        // --- Public endpoint to retrieve active weather alerts ---
        if (pathname === '/api/alerts') {
            try {
                const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
                const now = new Date().toISOString();
                const { data: alerts, error } = await supabase
                    .from('weather_alerts')
                    .select('*')
                    .gt('expires', now)
                    .order('sent', { ascending: false });

                if (error) {
                    return new Response(JSON.stringify({ success: false, message: error.message }), {
                        status: 500,
                        headers: {
                            'Content-Type': 'application/json',
                            ...corsHeaders
                        }
                    });
                }

                return new Response(JSON.stringify({ success: true, alerts }), {
                    headers: {
                        'Content-Type': 'application/json',
                        ...corsHeaders
                    }
                });
            } catch (err) {
                return new Response(JSON.stringify({ success: false, message: errMsg(err) }), {
                    status: 500,
                    headers: {
                        'Content-Type': 'application/json',
                        ...corsHeaders
                    }
                });
            }
        }

    return null;
}
