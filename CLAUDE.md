# Rebound AI

CSCE 289 final project by Frank Zhao and Joshua Russell, deployed so people can test it. It's not a public launch.

## Stories
Jira is the source of truth, so read the current story before starting it. Don't copy stories into this repo.
- Site: https://yuyangzhao037.atlassian.net, project `KAN`, Sprint 1 id 1, Sprint 2 id 2
- Put the story key in branch names and commits, such as `KAN-8`

## Stack
Next.js 16 (`src/proxy.ts`, not middleware), TypeScript, Tailwind 4, Supabase (Postgres, Auth), OpenAI `gpt-6-luna` through the Responses API with Zod structured outputs, Vitest, Playwright, Vercel.

## Commands
- `npm run dev`, `npm run build`, `npm run typecheck`
- `npm test`: safety and session rules, no network
- `npm run test:db`: access rules against the real database
- `npm run test:ai`: live scenarios, spends a little OpenAI credit
- `npm run test:e2e`: browser flows at phone width
- `npm run db:migrate`, `npm run db:seed`
- `npm run reviewer:add -- person@example.com "Display Name"`
- `npm run reminders:schedule -- https://your-app-url`: sets the database job that calls `/api/reminders` every 15 minutes
- `npm run build` runs the unit tests first, so a failing safety rule blocks every deploy
- Run browser tests against `next build && next start` with `E2E_BASE_URL=http://localhost:3000`. The dev server is too slow for them.

## Rules that must hold
- **Code has the final say on safety.** `src/lib/coach/checkin.ts` screens before the AI runs and checks its answer afterward. The AI can add caution but can never clear a flag.
- **The AI only picks exercise ids.** It writes no text that users see. All cues come from the reviewed library in `content/exercises.ts`.
- **Only approved entries reach users.** Always filter on `status = 'approved'`, because reviewers can read pending entries too.
- **Unclear means cautious.** Unclear or conflicting clinician items resolve to the stricter reading, and a restriction that maps to no movement blocks all app additions.
- **User text is data.** Send it through `input`, never `instructions`.
- **No health details in logs.** Use `src/lib/log.ts`, never `console.log` with user content. `safety_events` holds codes only.
- **Secrets stay in `.env.local`.** Never paste them in chat or commit them. Only `src/lib/supabase/admin.ts` and the scripts use the secret key.
