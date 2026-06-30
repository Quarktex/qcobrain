# qcobrain Intake

This is the onboarding source-of-truth for your co-brain. Fill it in by typing, voice-pasting (OS dictation),
or running `/onboard` for a guided conversation. Whichever mode you choose, this file is what `/onboard` reads
to scaffold your Day-1 setup.

**Hard cap: 7 questions.** Each answerable in under 60 seconds. Don't overthink — you can edit this file and
re-run `/onboard` any time; the wizard is idempotent.

> Nothing here is canon yet. `/onboard` turns these answers into `context/` files, `references/voice.md`,
> `connections.md`, the `digests/`, and fills the `{{placeholders}}` in `CLAUDE.md`. Facts only become
> citeable `wiki/` notes once they pass cite-or-refuse (see `references/kernel.md`).

---

## Q1 — Who are you, what do you sell, who do you sell it to?

Identity, offer, ideal customer. One paragraph each is fine. (Feeds `context/about-you.md` +
`context/about-business.md`.)

```
[Your answer here]
```

---

## Q2 — Paste 1-2 things you've written recently. Don't edit them.

An email, a post, a DM, a doc — anything that sounds like you when you're not trying. **Paste verbatim.**
Do NOT type these mid-conversation with an AI — chat-shaped samples contaminate your voice and are worse than
no samples. (Feeds `references/voice.md`.)

```
[Sample 1 — paste raw]
```

```
[Sample 2 — paste raw]
```

---

## Q3 — What are your 2-3 biggest priorities for the next 90 days?

Quarterly priorities, not yearly aspirations. Things that, if not done this quarter, would make you say "I
wasted it." (Feeds `context/priorities.md` + the `goals.md` digest.)

```
1. [Priority 1]
2. [Priority 2]
3. [Priority 3]
```

---

## Q4 — Where does revenue actually land, and where is it tracked?

Multiple answers OK. Payment processor, billing tool, invoicing app, a spreadsheet — wherever money shows up
and wherever you reconcile it. (Feeds `connections.md`. Skip or write "n/a" if you're pre-revenue.)

```
[Your answer here]
```

---

## Q5 — Where do you talk to customers, your team, and the outside world day-to-day?

Email (which one)? A team chat tool? DMs (which platform)? Phone? List the channels you actually live in.
(Feeds `connections.md`.)

```
[Your answer here]
```

---

## Q6 — Where do meeting recordings, notes, and important docs live?

A note tool, a transcription tool, a cloud drive, a folder on your desktop you keep meaning to organize — name
the real locations. (Feeds `connections.md`; these are the future inputs to `/capture`.)

```
[Your answer here]
```

---

## Q7 — What's the one task that eats your week, and where do you currently track work?

The single biggest time-suck or recurring drudgery, plus where tasks and projects actually live (a project
tool, a doc, a notebook). (Feeds `connections.md` + flags a first automation candidate.)

```
[Your answer here]
```

---

When this file is filled, run `/onboard` (or re-run it). The wizard scaffolds your Day-1 file set:
`context/about-you.md`, `context/about-business.md`, `context/priorities.md`, `context/state.md`,
`references/voice.md`, a populated `connections.md`, the four `digests/`, and a `CLAUDE.md` with its
`{{placeholders}}` filled.
