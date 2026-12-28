# ResumeRadar

An AI resume analyzer that runs in your browser. Drop in a PDF resume and in about ten seconds you get:

- an overall score out of 100 and an ATS (applicant tracking system) readability score
- a breakdown by section, with what's working and what to fix first
- keywords you're missing for the job you're targeting
- rewritten versions of your weakest bullet points, with one-click copy

Built with plain HTML, CSS and JavaScript. No build step, no server.

## Run it

1. Download or clone this repo.
2. Open `index.html` in your browser.
3. Get a free Gemini API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
4. Click **ADD API KEY** in the top bar, paste the key, and save.
5. Upload your resume (or paste the text), add a job description if you have one, and hit **Analyze my resume**.

A sample resume (`sample-resume.pdf`, for a fictional student) is included so you can try it right away.

## Your API key and your data

- Your key is saved only in your own browser (localStorage). It is never written into the code or sent anywhere except Google's Gemini API.
- Your resume text is sent to Gemini for the analysis and nothing is stored on a server.
- Don't commit your key to GitHub or share it on screen.

## How it works

1. **PDF.js** pulls the text out of your PDF, right in the browser.
2. The text goes to **Google Gemini** with recruiter-style instructions and a fixed JSON shape to fill in.
3. The app reads that JSON and renders the score ring, sections, keyword chips and rewrites.

The animated star background is a 2D canvas: a few thousand stars orbit a ring, and each frame fades slightly instead of clearing, which leaves the trails. It uses fewer stars on phones and stays still if your system has "reduce motion" turned on.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page structure: entry screen, nav, upload form, loader, results |
| `style.css` | All styling |
| `app.js` | PDF reading, Gemini call, results rendering, copy buttons |
| `fx.js` | Entry screen, scroll reveals, star galaxy background |
| `sample-resume.pdf` | Fictional resume for testing |
