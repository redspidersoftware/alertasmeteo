import { readFileSync } from 'fs';

const vars = readFileSync('.dev.vars', 'utf-8');
const envObj = {};
vars.split(/\r?\n/).forEach(line => {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) {
        envObj[match[1].trim()] = match[2].trim().replace(/^"|"$/g, '');
    }
});

async function run() {
    const res = await fetch('https://api.telegram.org/bot' + envObj.TELEGRAM_BOT_TOKEN + '/setWebhook?url=https://aemet-supabase-service.alertasmeteo.workers.dev/api/telegram-webhook');
    console.log(await res.json());
}
run();
