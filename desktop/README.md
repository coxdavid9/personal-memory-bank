# Jarvis at home

Use a private Windows 10 or 11 computer with Windows PowerShell 5.1. Save the desktop directory together. Review the script and run it from a standard user terminal. No administrator access or inbound ports are needed.

| Start command | Behavior |
| --- | --- |
| `.\Jarvis.ps1` | Type questions through your existing Jarvis login. Password input is hidden and the cookie stays in memory. |
| `.\Jarvis.ps1 -Remote` | Also check for requests from Tasks every 20 seconds. This can keep the free server awake. Use only while needed. |
| `.\Jarvis.ps1 -VoiceId` | Require a matching local OpenUltron voiceprint. Say “Jarvis, what are my priorities today?” |
| `.\Jarvis.ps1 -Offline -LocalModel llama3.2` | Use an already installed Ollama model without sending questions to the cloud. Substitute your installed model name. |

Switches combine. Use quit to end the session. Voice mode needs Windows speech recognition and a microphone. The optional -Voice switch alone accepts anyone in earshot. Use it only in private. Voice can be imitated. Keep sensitive decisions in the authenticated app. Spoken answers are limited to the first 600 characters.

For -VoiceId, install [OpenUltron](https://github.com/codeWithNitish01/OpenUltron) in a separate environment, complete its local Voice ID enrollment and activate that environment so python can import ultron.voice_id. Close its microphone listener while using this script. The adapter passes mono PCM over stdin, resamples locally and rejects missing or inconclusive scores. It does not copy the model into this repository.

Home PC commands support calculator, notes, Jarvis and ClearCFO. They open fixed apps or websites. Requests expire after 30 minutes. No arbitrary shell commands, unattended file access, screen uploads or credential entry. A launch acknowledgement cannot prove a website finished loading. Local conversations stay local. Cloud questions share the same history as mobile.

## Mobile and operations

In Tasks, enter a request and choose Run in background. Open a task to see its result. Approvals remain in Chat. Telegram also accepts /task followed by text. See [Telegram setup](../TELEGRAM.md). Use a non-sensitive sample. Check that a completed task produces one alert and the prompt stays out of it. Test a queued desktop cancellation with the companion closed. When the companion is running, try Calculator.

Morning briefing is off by default. When enabled, the first check from 7 through 10:59 am Chicago time queues one briefing per local date. Availability depends on Render being awake or scheduled checks being active. Configure only after considering normal model usage. Jobs interrupted for 30 minutes are marked failed and never replayed automatically. Check Chat before resubmitting. Latest 40 tasks are shown. Records persist in the private database.

Existing OpenAI model stays the default. Optional JARVIS_FAST_MODEL and JARVIS_FALLBACK_MODEL accept compatible model identifiers on the existing account. The agent retries transient failures once while preserving tool constraints. No new API provider receives data. The local model runs only on explicit local requests. Use local followed by a question when signed in with -LocalModel.
