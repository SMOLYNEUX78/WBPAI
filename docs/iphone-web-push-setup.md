# iPhone background notifications

The collector sends comfort, red IAQ, and heating prompts every five minutes while the phone app may be closed. This first deployment is scoped to the Bridgewood home; extend the building-to-sensor mapping before using it for other homes.

1. Run `Supabase-code/Web Push Subscriptions.sql` in the production Supabase SQL Editor. The table is private to the signed-in home custodian. Do not make it public.
2. After pulling the code on the collector tablet, run `npm ci` in `backend`, then `node -e "console.log(require('web-push').generateVAPIDKeys())"` once. Keep the private key out of Git.
3. Set `REACT_APP_WEB_PUSH_PUBLIC_KEY` to the generated public key in Vercel and redeploy the frontend. The public key can be shared; it must match the worker's key.
4. On the collector tablet, add `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`, and `PUSH_HOME_BUILDING_RECORD_ID=95730b9e-6541-4467-ab32-ca81abc5cb24` to `backend/.env`. The existing `SUPABASE_KEY` must be a service-role key for the worker's table reads and delivery-state updates. Never place it in Vercel's frontend environment.
5. Add `push-notifications` to `COLLECTOR_PROCESSES` and restart the collector runner. Check its log for `[push]` errors. The worker must remain running for background delivery.
6. On the iPhone, add WBP to the Home Screen, open it from that icon, sign in, and switch on **Phone suggestions** in the menu. Allow the iOS notification prompt. The old local notification permission alone is not a push subscription; each phone must opt in again.

The worker waits 20 minutes before a comfort/IAQ alert, checks that readings are fresh, and limits repeats to 12 hours. It asks about a sustained gas run only in cooler weather and suppresses repeats after an answer. Push acceptance by the remote service does not guarantee that iOS displayed the alert; check iPhone notification and Focus settings if delivery is silent.
