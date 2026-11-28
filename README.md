# TimberNeighbors: how to put it online with Netlify

What's in this folder
- public/index.html: the website (chat, DIY/pro section, FAQ)
- public/partners.html: the page for contractors
- netlify/functions and lib: the server side. It sends the chat to Claude (your key stays hidden) and, when someone asks for a specialist, writes an AI summary and emails you the lead with the photos attached
- lib/knowledge.js: the log home notes the AI uses
- netlify.toml: settings Netlify reads automatically

## 1. Get two keys
- Anthropic key: console.anthropic.com, then API Keys. Add a little credit and SET A MONTHLY SPEND LIMIT in settings. Every chat costs a small amount.
- Resend key: resend.com, make a free account, then API Keys. (The free test sender only delivers to your own email, so use the same email as your Resend login while testing. To send from your own domain, verify it in Resend later.)

## 2. Put the folder on GitHub
1. Unzip this file. Make a free GitHub account and click New repository (name it timberneighbors).
2. Click "uploading an existing file" and drag in everything inside the unzipped folder (the public, netlify, and lib folders, plus netlify.toml and README.md). Click Commit.

## 3. Deploy on Netlify
1. Sign up at netlify.com with GitHub, choose to add a new project from an existing GitHub repo, and pick the repo. Netlify reads netlify.toml, so you shouldn't need to change any build settings.
2. Add these environment variables (during setup, or later in the site's settings followed by a redeploy). If Netlify offers a "contains secret values" option, turn it on for the keys.
   - ANTHROPIC_API_KEY = your Anthropic key
   - RESEND_API_KEY = your Resend key
   - LEAD_TO_EMAIL = the email where you want leads
3. Deploy. You'll get a live link in a minute or two.

## 4. Test it
Open the link, chat, attach a photo, tap Talk to a specialist, and fill in the card. A lead email should reach your inbox with the summary, the full chat, and the photos. Also submit the form on the partners page. If something fails, look at the function logs in your Netlify site for the error.

## 5. Your domain
In your Netlify site settings, open the domain settings, add your domain, and follow the DNS steps Netlify shows you. HTTPS is set up for you.

## Plans and limits
Netlify's free plan allows commercial use within its limits, and the limits are hard: when the monthly credits run out the site can stop working until the month resets. Before you start Google Ads, move to a paid plan or watch your usage closely.

## Keeping AI costs low
- Text-only chats use CHAT_MODEL (default Claude Haiku 5.5, the cheapest). Chats with photos use VISION_MODEL (default Claude Sonnet 5.5, better at reading photos). Change either in your environment variables.
- The long instructions and knowledge notes are cached, so repeat messages cost far less.
- Photos are shrunk before sending, and each chat is capped at 5 photos for the lead email.
- Set a monthly spend limit in the Anthropic console and check usage weekly.

## Google Ads (when you're ready)
- Add your Google tag snippet where the comment near the top of public/index.html says so. In Google Ads, create a conversion that counts the event named generate_lead (the chat page fires it when someone submits the specialist card). Google's own help pages have the current steps.
- Every lead email shows where the visitor came from (ad, campaign, keyword, when the ad link carries them) and whether the ZIP is in NC, SC, or outside.
- Start with a small daily budget and watch cost per lead, not just clicks.
- Add a privacy policy page before running ads, since you're collecting names, emails, and photos.

## Teaching the AI more
Open lib/knowledge.js, add short plain-sentence notes under the right heading, save, and redeploy.
