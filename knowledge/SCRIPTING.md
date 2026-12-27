# Writing a script that sounds like a person

For videos that start from words instead of footage: a voice-over, a talking-head you will record, an ad. Use it yourself or hand it to your AI ("write the script following knowledge/SCRIPTING.md").

The one rule above all: **never write a script in one shot.** "Write a script about X" gives the same generic script everyone else gets. Work in the steps below.

## The steps

1. **Facts.** Gather them from primary sources you opened yourself. For each fact, ask: out of 100 viewers, how many do not know this? Keep the five to ten that most do not.
2. **Territory.** Before choosing an angle, map the ground: who is involved, where the money goes, the knock-on effects, what real people say about it (comments, forums, search interest), the history, what is contested. Then write down one to three connections most coverage misses.
3. **Angle.** What do the other videos on this topic say, and what do they leave out? Take the least common lens that is still true.
4. **Structure.** Pick one that fits and is not the one you used last time:
   - *Breakdown*: here is the thing, here is how it works.
   - *Head-fake*: you think it is about A; it is about B.
   - *Rumour check*: the claim, then what the evidence says.
   - *Cold open*: start inside the moment, explain after.
   - *State change*: before, the turn, after.
   - *Mechanism*: one cause, followed step by step.
   - *Versus*: two things, one decisive difference.
5. **Outline as claims.** Each beat is a claim ("the bug ran before the lock was checked"), not a topic ("the lock"). Then mark:
   - the first line, which delivers the title's promise;
   - the one thread the script follows;
   - the loops: each question and where it is answered;
   - the one plain picture the viewer will remember;
   - where the non-obvious connection lands;
   - the ending. Draft three: the strongest closing statement, the strongest question to the viewer, and the strongest loop back to line one. Keep the one most likely to make the viewer feel something. If two are close, take the kind you did not use last time.
6. **Check the outline's facts.** Every name, date and number traces back to step 1, or it is cut. Keep every hedge the source uses ("expected", "appears to", "says").
7. **Draft out loud.** Write it the way you would explain it to a curious, slightly sceptical friend, about a third longer than the target. Then cut to length, keeping every specific and the line that sounds most like a person.
8. **Critique in a fresh context.** A second model, or a fresh session, reads the draft with the prompt below. Fix what it finds.
9. **Ear pass.** Read it aloud. Fix anything you trip on.

## Line rules

- Spoken language: contractions, short fragments, no corporate words.
- One new thing per sentence. A sentence carrying three new names or numbers loses the listener.
- Under about 25 words a sentence.
- Vary sentence length. After one or two long sentences, a short one (five words or fewer) as a beat: a turn, a reveal, a punch. Vary it, do not alternate mechanically.
- Join beats with "but" and "so". "And then" means the beats are a list, not a story.
- One number per idea. A script full of figures is remembered as none.
- Say what you think plainly, or do not say it. Cut "to me", "in my opinion", "if you ask me".
- Do not narrate the script: no "here's the thing", "let's dive in", "two numbers tell the story", "in this video".
- Do not claim experience you do not have. A narrator with no past must not say "when I first tried this".
- The first line must share its key word with the title. The viewer clicked for that word.
- The last line is built from something the script set up. A stock close ("and that changes everything") gives the viewer nothing.

## What makes it authentic

- It is about the viewer's thing, not yours.
- It is specific: a name, a date, an amount, a place. Specific reads as true.
- It admits the catch. A claim that carries its own limit is believed.
- It has a point of view the facts support, said once.
- It sounds like one person. Read two lines aloud: if they could have come from anyone, rewrite them.

## The critique prompt (step 8)

> You are a strict script editor. Read this script once, at speed, as a viewer who has never seen the channel. Do not rewrite it. List, with the exact sentence and a concrete fix: (1) anything hard to follow on one listen: a second thread, a sentence carrying more than one new thing, an unclear "it" or "he"; (2) whether line 1 delivers the title's promise ("[title]"); (3) whether the last line lands on its own, and whether a question, a statement or a loop back to line 1 would hit harder; (4) any line that sounds like an announcer or an AI; (5) any claim beyond these facts: [facts with sources], or a hedge the sources use that the script dropped; (6) where it sounds read rather than said. Under 300 words. No praise.

## From script to video

1. Record it, or generate a voice you have the rights to use. Put the file in the project's `media/`.
2. Hasami transcribes the recording and cuts it like any footage: `hasami cut`.
3. Ask for pictures where the script describes things. The editor replies with a shot list if the project has none. See [SOURCES.md](../docs/SOURCES.md).

## The cold read

Whoever writes a script knows the subject by then and cannot hear what is missing. Before the voice is recorded, have it heard once by someone who knows nothing: in the app a fresh AI does this by itself; an agent can ask a helper that sees only the script, or read it that way. Ask where they were lost, bored or talked at, and to retell it from memory. Repair only those lines, once. More words are often the fix, not fewer.
