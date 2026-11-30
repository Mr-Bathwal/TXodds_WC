// =====================================================================================
// FILE: src/app/api/webhooks/txline/route.ts  -  POST /api/webhooks/txline : "PUNDIT" TELEGRAM
// ALERTS
// =====================================================================================
// KEYWORDS: webhook receiver, template-based commentary (NO AI/LLM), Telegram Bot API sendMessage,
// optional env credentials, graceful no-op without them.
// FLOW: an event ({ event, team, minute }) arrives -> pick a random canned template -> add a
// market-context line -> if Telegram env vars exist, POST to the Telegram
// Bot API; otherwise just log it and return success.
// HONEST NOTES: the commentary is random picks from fixed text arrays (the code comments say
// 'free', 'no OpenAI'); the endpoint does not authenticate the caller (no shared
// secret / signature check), so anyone who knows the URL could trigger messages; Markdown special
// characters in `team` are not escaped.
// NextResponse for JSON replies.
// CROSS-Q (brief): WHY templates instead of an LLM?  A: free, deterministic and no API key - a
// 'pundit' message is picked from canned strings with the team name filled in. WHY a webhook?  A:
// lets an external feed push events (goal, red card...) instead of us polling. HONEST/SECURITY
// NOTES: the endpoint has NO authentication or signature check, so anyone who can reach the URL
// could trigger Telegram messages (spam); the payload is not validated beyond reading three fields;
// Telegram credentials come only from env vars and nothing is sent when they are missing (it only
// logs).
import { NextResponse } from "next/server";

// Canned commentary. {team} is a placeholder replaced below.
// Canned message templates ({team} is replaced later).
// 100% FREE Pundit Templates (No OpenAI API needed!)
const GOAL_TEMPLATES = [
  "GOAL for {team}! Absolute screamer. Defending was non-existent, my nan could have stopped that. Market goes wild!",
  "Back of the net for {team}! What a strike! Odds just flipped completely.",
  "Goal! {team} takes it! That's why you don't park the bus. Market is scrambling right now.",
  "{team} scores! Unbelievable scenes. If you bet against them, you're crying right now."
];

const CARD_TEMPLATES = [
  "Red card for {team}! Shocking challenge. He had to go. The market is shifting massively against them now.",
  "{team} is down to 10 men! What was he thinking? Absolute madness. Odds are crashing."
];

const GENERAL_TEMPLATES = [
  "Huge momentum shift here. {team} is pressing hard. Expect an odds swing shortly.",
  "The market is moving! Heavy volume coming in on {team}."
];

// Pick one random item from an array.
// getRandom: pick one element at random.
function getRandom(arr: string[]) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// POST handler.
// POST handler wrapped in try/catch: any error becomes a 500 JSON response.
export async function POST(req: Request) {
  // Everything is inside try/catch so a bad request returns a JSON error instead of crashing.
  try {
    // Parse the JSON payload.
    // Read the JSON body.
    const body = await req.json();
    
    // Expected payload shape (example): { event: 'goal', team: 'France', minute: 90, ... }.
    // Example TxLINE Webhook Payload:
    // { event: "goal", team: "France", minute: 90, odds_home: 1.1, odds_away: 8.5 }
    // Fields used: event type, team name, minute.
    const { event, team, minute } = body;

    // Build the message by event type: goal, red_card, or a general alert; `team || 'them'` handles
    // a missing team name.
    // Build the message by event type: goal / red_card / anything else.
    let message = "";
    if (event === "goal") {
      // `.replace(/{team}/g, ...)`: global regex replace of every {team} placeholder (falls back to
      // 'them').
      message = `⚽ **${minute}'** - ` + getRandom(GOAL_TEMPLATES).replace(/{team}/g, team || "them");
    } else if (event === "red_card") {
      message = `🟥 **${minute}'** - ` + getRandom(CARD_TEMPLATES).replace(/{team}/g, team || "them");
    } else {
      message = `⚡ **${minute || 'LIVE'}'** - ` + getRandom(GENERAL_TEMPLATES).replace(/{team}/g, team || "them");
    }

    // Append a market-context line.
    // Add market context
    // Add a fixed footer line.
    message += `\n\n📊 *TxLINE Odds Update:* Check the dashboard for real-time market shifts!`;

    // Telegram credentials come from env vars (never hard-coded).
    // 100% FREE Telegram Bot API (No subscriptions needed)
    // Telegram bot credentials from the environment (never hard-coded).
    const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
    const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;

    // No credentials -> log the message and return success (so the endpoint works in demos).
    // Not configured -> log and succeed without sending.
    if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
      console.log("Webhook received, but Telegram credentials are not configured.");
      console.log("Message generated:", message);
      return NextResponse.json({ success: true, message: "Webhook logged (Telegram not configured)" });
    }

    // Send to Telegram: POST https://api.telegram.org/bot<TOKEN>/sendMessage with chat id, text and
    // Markdown parse mode.
    // Send the message to Telegram
    // Telegram Bot API URL (the token is part of the URL path).
    const tgUrl = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
    const res = await fetch(tgUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Body: chat id, text and Markdown parsing.
      body: JSON.stringify({
        chat_id: TELEGRAM_CHAT_ID,
        text: message,
        parse_mode: "Markdown",
      }),
    });

    // Telegram returned an error -> throw so the catch block reports it.
    // Non-2xx from Telegram -> throw so the catch returns a 500 with the message.
    if (!res.ok) {
      const errorText = await res.text();
      console.error("Telegram API Error:", errorText);
      throw new Error(`Failed to send to Telegram: ${errorText}`);
    }

    // Success response.
    return NextResponse.json({ success: true, message: "Pundit message sent!" });

  // Catch-all: log and return 500 with the message.
  // Catch-all error handling.
  } catch (error: any) {
    console.error("Webhook Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
