# SkillRoute: presentation speech

About 4 minutes at a relaxed pace. There is one part per slide. Words in [brackets] are for you to fill in or do.

---

## Slide 1: SkillRoute (about 20 seconds)

Good morning everyone. We are [team names], and our project is **SkillRoute**.

SkillRoute helps Class 8 students with fractions. When a student gets a question wrong, it finds out *why* they got it wrong. It then gives them practice aimed at exactly that mistake, and a teacher approves everything before the student sees it.

## Slide 2: The problem (about 35 seconds)

Meet Asha. She scores 4 out of 10 on a fractions quiz.

A score of 4 tells her teacher very little. But look at her working: she wrote 1/2 + 1/3 = 2/5. She added the tops and added the bottoms. That is a very common mistake, and her working shows it clearly. Her score hides it.

Today, three things go wrong:
- students get the same generic revision, whatever their mistake was
- teachers don't have time to read every student's working
- if we ask an AI to write practice questions, the AI itself can get the maths wrong.

## Slide 3: How it works (about 45 seconds)

SkillRoute works in four steps.

1. **Asha takes the quiz.** She can upload a photo of her handwritten working, or record a short voice note.
2. **The AI finds the mistake.** It must quote her own working as evidence, and our code checks that the quote really exists.
3. **Practice is built for her mistake.** Every practice answer is recalculated in code. Nothing reaches Asha until the teacher approves it.
4. **She tries again.** Her second attempt uses a different quiz. Her learning plan then marks each skill as resolved, still a problem, or a new gap.

## Slide 4: Who does what (about 30 seconds)

There is one simple rule: **the AI reads and writes, code checks, and the teacher decides.**

The AI reads handwriting, understands voice notes, names the mistake and writes the feedback. We picked each model by testing it live. Code does all the grading and all the final arithmetic. The teacher confirms each finding, can remove any question, and releases the feedback.

## Slide 5: Results (about 40 seconds)

We tested SkillRoute with the real AI models.

Diagnosis scored **100 per cent** on all four measures: matching skills, matching mistakes, updating the learning plan, and spotting prompt-injection attempts.

Now the honest part. The small AI model got about 4 in 10 practice answers wrong. For example, it said 3/4 + 5/6 = 17/12, but the right answer is 19/12. Our code caught **every one of those**. So zero wrong questions could reach a student. This is exactly why we check the AI's maths in code.

## Slide 6: Safety (about 30 seconds)

Students upload photos and notes, and someone could hide instructions in them to trick the AI. SkillRoute treats everything a student uploads as untrusted. Grading never depends on the AI, and the teacher sees a warning when something looks suspicious.

The AI key never reaches the browser. It stays on the server.

## Slide 7: What we learned and what's next (about 40 seconds)

We learned three things:
1. AI is great with language, but its maths must be checked in code.
2. Live tests beat assumptions. Our first live run scored 69 per cent on mistakes; after the fixes it reached 100.
3. Ask the AI for less at once, because long answers get cut off.

Next, we want to add more topics such as decimals, ratio and algebra, add teacher accounts with a proper database, and use a stronger model for practice.

You can try SkillRoute live at **skill-route-bx7e.onrender.com**.

Thank you. We're happy to take your questions.

---

## Tips

- If you go live during the talk, open the app a minute early. The free Render server sleeps when nobody uses it, and the first load can take about 50 seconds.
- Never show the Nexus API key or the teacher PIN on screen.
