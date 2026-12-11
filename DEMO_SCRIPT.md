# Zubaan: 5-minute demo script (finale, 13 Dec 2026)

For the presenter on stage. Starts in English, then moves to Hindi, Kannada and an English customer page.

What has been checked: every line below ran with the real Gemini key, typed into the same Live session the
microphone uses (scripts/live-gemini-only-20.ts, 11 Dec). Reads reached Gemini 20/20 on both runs; browser voice was 0.
What has not been checked: none of this has run on a real microphone in the hall, or with the customer page on a
real phone. Rehearse both once before going on stage (see "Before you start").

## Before you start (10 minutes before)

1. Start the app from a fresh demo: Settings → Demo data → Reset, or `POST /api/demo-reset`. The app starts in English with 4 memory entries.
2. Open Chrome or Edge (not Brave). Allow the microphone.
3. Click once anywhere on the page. This warms up the Live session; the pill should read **Gemini · Aoede**.
4. Put the customer page on a second screen or phone: open an order → **Copy link**. On a phone the link needs `PUBLIC_BASE_URL` (a tunnel), never localhost.
5. Say one test line ("open the promise ledger"). If the pill shows **OFFLINE** or **RECONNECTING** for more than 30 s, use the backup at the end.

## 0:00 to 0:30: the problem (no app yet)

> "A tailor takes twenty orders a day by word of mouth. Amounts get misheard, dates get forgotten, and when the
> customer says 'I never agreed to that', there is nothing to show. Zubaan lets the owner just speak."

## 0:30 to 1:30: English, read only

| Say | What the audience sees |
|---|---|
| "Open Zubaan Command." | The Command Center: robot in the middle, feature circles around it, Live Brain card on the right. |
| "How much does Sharma ji still owe?" | Live Brain lights You → Model → Plan check → Tool → Database. The answer is spoken; the amount comes from the database, not the model. |
| "Show me the balances as a chart." | A bar chart appears, one bar per order with money due. Every number is from the records. |
| "Find the blue kurta order." | Matching orders appear, marked strong or possible. Without a key it says "basic search". |

Line to say: *"The AI plans. Code looks up every name, amount and date."*

## 1:30 to 2:30: a write needs the owner's yes

| Say | What the audience sees |
|---|---|
| "Sharma ji paid 200 rupees." | She reads it back. It starts with a memory hint ("Note: likes a slim collar.") and ends with "Record it?". The robot turns amber; chip 05 says **NEEDS YES**. Nothing is saved yet. |
| (wait for her to finish) "Haan." | The payment is saved. She says "Saved". The balance drops by 200 on screen. |

Line to say: *"Money, dates, sending and deleting are never saved until the owner says yes. The model cannot say yes for him."*

Memory (optional, 20 s): "Remember that Gupta ji likes a loose fit." → read-back → "Haan." → it appears on the Memory card.
Point out that memory only suggests. It never fills an amount or a date.

## 2:30 to 3:30: three languages at once

| Say | What the audience sees |
|---|---|
| (top bar) switch the app to **हिं (Hindi)** | The screen and her voice switch to Hindi. |
| (in Kannada, no switch needed) "ಇಂದಿನ ಹಿಸಾಬ್ ತೋರಿಸಿ" (show today's accounts) | Daily Hisaab opens; she answers in Hindi, the app language. She understands Hindi, English, Kannada, Marathi and Tamil speech whatever the app language is. |
| "Gupta ji ko link bhejo." | The order opens and the **WhatsApp** button pulses. She says one tap is needed. **Tap it yourself**: the app never sends by itself. |
| On the customer screen, choose **English** | The customer sees "Gupta ji, Sherwani, total …, delivery 10 December 2026. Is this correct?" in English only. |

Line to say: *"The owner speaks Kannada, hears Hindi, and the customer reads English. Amounts and dates are filled in by code on every side."*

## 3:30 to 4:30: the customer answers

| Do | What the audience sees |
|---|---|
| On the customer page, tap **Haan** (or say "haan") | The owner's screen updates live. A clip of the customer's voice is attached to the order. |
| Owner: "Play the customer's voice." | The clip plays back. |
| Owner: "Verify this record." | The chain check runs on the order's history. |

Line to say: *"Each confirmed step is added to a hash-chained history: a timestamped record that supports a claim."*

## 4:30 to 5:00: close

> "Show me how you work." (Hindi: "dikhao kaise kaam karti ho")

The Live Brain replays the last real run, step by step, with times.

> "Zubaan: the owner speaks, code checks, the customer confirms. No install for the customer."

## Backup lines (if something goes wrong)

| Problem | What to do or say |
|---|---|
| Pill stays **RECONNECTING** | Keep talking to the audience. It retries at 0.5, 1, 2 and 4 s, then every 5 s. After 30 s a red banner appears: reload the page and click once. |
| She asks "Yes or no?" after your "haan" | Your yes came before her read-back finished. Say "haan" again once she stops. (In the real-key runs, 3 of 18 yeses were ignored like this. None were saved wrongly.) |
| She misheard a number | Say the correction: "200 nahi 250". She reads the new amount back; nothing is saved until "haan". |
| A wrong page opened | "Go back." Or press **Back** in the top bar. |
| Microphone does not work in the hall | Type the same lines in the box at the top ("Speak or type …"). They go to the same Live session. |
| No internet or no key | Say: "Without a key, Zubaan still starts; meaning search becomes basic search and the voice session shows OFFLINE." Do not run the voice part. |
| Customer page cannot open on the phone | Show it on the laptop in a second tab. Tunnel addresses change on every restart, so copy the link again. |

## Do not say

- "proof", "legally binding", "guaranteed", "will". Say "a timestamped record that supports a claim"; say "may" or "anumaan" for forecasts.
- "verified" unless the check ran on stage.
- That WhatsApp sends automatically. It needs one tap.
- 22 languages, or Wispr or Sarvam support. The demo uses Hindi, English and Kannada.
