# Telegram for Jarvis

Use a dedicated bot. Jarvis registers its webhook automatically, replacing any existing webhook on that bot. No Python service or desktop session is needed.

1. Create a bot in Telegram with @BotFather and /newbot. Keep the token in Render's secret environment settings only. Use your own numeric Telegram user ID from a Telegram Desktop data export or trusted local bot tooling. Never use the bot ID or a group ID.
2. On personal-memory-bank set TELEGRAM_BOT_TOKEN and TELEGRAM_OWNER_ID. APP_URL must be the public HTTPS app origin. Save and redeploy. Without both settings the integration is dormant.
3. From that private account send /start and an ordinary text question. Check the web chat for the exchange. Check an unrelated account gets no response. Approvals stay in the web app. Bot conversations pass through Telegram. Keep sensitive information out of them.
4. Send /test and lock the phone. Confirm both the immediate and delayed notifications. Reply with the supplied /enable command only after successful receipt. /status reports the last scheduler check. /pause stops future Telegram reminders. Only future due times after activation qualify, with up to 24 hours of catch-up. Existing ntfy jobs may already be pending. After verification remove NTFY_TOPIC on Render. Email is independent.
5. Render free instances sleep. For unattended checks set the GitHub Actions repository variable JARVIS_TELEGRAM_SCHEDULER to enabled after testing. Run Jarvis reminders manually and inspect the result. Scheduled jobs run roughly every ten minutes and may run late or consume billable minutes beyond the included allowance. Check the plan first. Leave the variable unset to skip scheduled jobs. Use calendar alarms for exact deadlines.
6. Check a future reminder and another marked complete before due. Confirm delivery only for the first. Check /status after a restart. Remove the variable and bot settings to roll back. Revoke the bot token via BotFather when retiring the bot.

The webhook validates Telegram's secret header and the owner. Duplicate updates are claimed before agent execution. Interrupted actions are not replayed automatically. Confirm results in web chat after an outage. A successful Telegram API response does not prove lock-screen delivery. Delivery retries can duplicate an alert after an ambiguous network failure.

Design informed by OpenUltron's private Telegram channel and scheduled notification behavior. This Node implementation uses Jarvis's PostgreSQL reminders and existing agent. No upstream source copied.
