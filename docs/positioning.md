# Positioning — what qcobrain is, and the category it owns

> The market framing in one page: the category qcobrain defines, the problem it exists to kill, who it
> serves, and the one thing that makes it different. For the mental model behind the product see
> [`concepts.md`](concepts.md); for *why* it's built this way, [`ARCHITECTURE.md`](../ARCHITECTURE.md).
> This doc is the *why it matters* — read it to explain qcobrain to someone in sixty seconds.

---

## The one line

**qcobrain is the co-brain that cites its sources** — an open-source, self-evolving memory you clone
into your IDE, where every autonomous write must trace to a verbatim source or it is refused.

The category it owns: **provenance-governed AI memory** — the governed second brain for the agentic era.
Not a notes app, not a vector store, not a chatbot with your docs stapled on. A memory layer whose
defining property is that **it cannot lie to you**, because nothing enters it that can't be traced.

---

## The problem — and the wedge

Agentic IDEs and AI assistants are brilliant and **stateless**. Every session starts cold: the model
re-derives who you are, what you decided, and what your business is — and when it doesn't know, it
guesses. A confident, unsourced guess is indistinguishable from a fact until it costs you.

The obvious fix — "give the agent a memory" — quietly makes it worse. **Memory without provenance
rots.** Notes drift from reality. Yesterday's speculation hardens into "fact." One hallucination gets
written down and is cited by the next, which is cited by the next. Within weeks the store you trusted is
poisoned in ways no one can audit — and an ungoverned memory that lies with a straight face is worse than
no memory at all.

That is the wedge. Everyone is racing to bolt memory onto agents; almost no one is governing what gets
written. **qcobrain's answer is a single hard rule applied to every write, human or autonomous: if a
claim can't be traced to a real source, it does not enter the brain. Not discouraged — structurally
refused.** We call it **cite-or-refuse**, and it is the whole differentiator.

---

## Why provenance is the durable moat

Anyone can add a memory feature in a weekend. The hard part — the part that compounds into a moat — is
making memory you can *trust at scale, over time, as it writes to itself*. Provenance is what makes that
possible, and it is durable for three reasons:

- **It compounds asymmetrically.** Sourced facts accumulate and reinforce each other; unsourced ones are
  refused at the gate. A provenance-governed brain gets *more* trustworthy as it grows, while an
  ungoverned one gets *less*. Time is on qcobrain's side and against the alternative.
- **It is the only safe foundation for autonomy.** The moment a memory writes to itself — loops, agents,
  background jobs — ungoverned memory becomes a self-poisoning machine. A provenance gate is the one
  mechanism that lets a brain evolve on its own *without* drifting into fiction. Autonomy without
  governance is a liability; qcobrain makes the two coexist.
- **It can't be retrofitted.** Provenance has to be in the data model from the first write, enforced on
  every write, or the chain has gaps and the guarantee is gone. It is an architecture, not a feature —
  which is exactly why a competitor can copy the word but not the property.

The bet, stated plainly: **as agents do more of the writing, the only memory worth trusting is the one
that can prove every line.** Provenance is the connective tissue that lets autonomy, governance, and a
shared substrate coexist — pull any one corner and the other two collapse.

---

## Who it's for

qcobrain is for people whose work runs on an agentic IDE and who need a memory that **compounds and can
be trusted**, not one that quietly rots:

- **Founders and operators** who make decisions all day and can't afford their tooling to invent a
  launch price, a metric, or a past commitment. They need a brain that says *"I don't have that sourced"*
  instead of guessing.
- **Developers and AI engineers** building with agents who want long-term memory that is auditable,
  greppable, and free of vendor lock-in — plain files they can read, diff, and version, not an opaque
  index they have to trust.
- **Researchers and analysts** assembling a knowledge base where every claim must trace back to where it
  came from, and where "I read this somewhere" is never good enough.
- **Small teams** who want a shared, governed knowledge base that many people — and many models — can
  feed without it turning to mush, because every input keeps its attribution.

The common thread: they have already felt how a confident, unsourced answer costs them, and they want
memory that earns trust instead of assuming it.

---

## Key use cases

| Use it as… | What that looks like |
|---|---|
| **A business co-brain** | The sourced truth about your company — decisions, pricing, positioning, metrics — so you and any model act with full context. Ask it anything; get a cited answer or an honest refusal, never a fabrication. |
| **A research brain** | Capture articles, transcripts, and papers; every distilled claim links back to a verbatim quote in the original. A literature base that can prove itself, note by note. |
| **A team knowledge base** | A shared, governed store many people and models feed. Provenance keeps inputs attributed and separable — you can always tell what *you* established, what was *inferred*, and what *someone else* claimed. |
| **An agent's long-term memory** | A trustworthy, auditable memory layer agents read from and write to — where self-updating loops harvest new facts through the same gate, so the memory grows without ever poisoning itself. |

One substrate, four jobs — and the same rule governs every write into all of them.

---

## What makes it different

- **Provenance-or-silence.** Every claim traces to a verbatim source, or qcobrain says it can't. A
  confident guess is the one thing it will not do — the failure mode most memory systems treat as a
  feature, qcobrain treats as a bug.
- **Markdown + grep — no lock-in.** No database, no server, no embeddings to rebuild. The entire brain is
  plain files you can read, diff, `grep`, and own. Boring on purpose; a workflow you can audit beats a
  magic box you have to trust.
- **Model-agnostic.** Built for any agentic IDE. One operating contract lets any model — today's or a
  future one — open the folder cold and run it correctly. Your memory outlives any single model.
- **Self-evolving, but governed.** Two loops keep the brain fresh — a fast per-session loop and a slow
  periodic one — and both pass the same gate. Autonomy never bypasses governance, so the brain can update
  itself without lying to itself.
- **Open-core, no strings.** The core needs **zero** external services — no account, no key, no network.
  An optional, off-by-default layer (the Quarktex relay) lets the brain call remote agents; delete it and
  the core is completely unaffected. Anything a remote agent returns still enters only as an attributed,
  sourced claim.

---

## The positioning statement

> **For** founders, operators, and developers who live in agentic IDEs and need a memory that compounds
> instead of rotting, **qcobrain** is a **provenance-governed co-brain** — an open-source, self-evolving
> second brain you clone into your IDE — **that** writes nothing it can't trace to a verbatim source, so
> sourced truth accumulates and hallucinations are refused at the gate. **Unlike** the status quo of
> ungoverned AI memory, where confident guesses harden into "facts" and quietly poison the store, qcobrain
> makes provenance structural: if it can't cite it, it says so. **It is the co-brain that cites its
> sources.**

---

## How to talk about it

When you describe qcobrain, lead with the **category and the rule**, not a feature list:

- It owns **"provenance-governed AI memory"** — say the category, then the proof: *cite-or-refuse.*
- Anchor on the **failure mode it kills**: ungoverned memory that rots. That is the pain everyone with an
  AI memory has felt; qcobrain is the answer to it.
- Reach for the tagline as the close: **the co-brain that cites its sources.**

The trap to avoid is selling it as "notes for AI" or "another memory layer." The whole point is the
*opposite* of an ordinary memory layer: this is the one that **refuses to write what it can't prove.**
