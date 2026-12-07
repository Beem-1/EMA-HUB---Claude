# Security

EMA Hub stores research data about people, often health data. Please report
security issues privately, not in a public issue.

- Use GitHub's **Report a vulnerability** button on this repository
  (Security → Advisories), or email the maintainer listed on the
  repository's profile.
- Describe the issue and how to reproduce it. We aim to reply within a week.

In scope: anything that lets someone read or change data they should not
(another study's data, another participant's answers, researcher accounts),
leaked keys, and ways around the database's row level security.

When you run your own installation, you are its data controller or
processor: keep your Supabase keys secret, restrict who is on the
`researchers` list, and keep the installation up to date.

## Protections built in

- Every table has row level security. Researchers must sign in with a
  second step (an authenticator app code); without it the database returns
  no study data.
- Participants are anonymous. Their codes are 10 random characters, and
  guessing is limited to 5 wrong attempts per 15 minutes.
- Participants can only change their own settings and recent answers; team
  roles limit who can change a study. Changes to studies, teams, surveys
  and participants are logged by the database.
- Notifications never contain survey names, and are only sent to known
  push services.
- Both apps send a strict Content-Security-Policy and other security headers.
- CI runs `npm audit`, ESLint, CodeQL and Gitleaks on every pull request,
  and Dependabot proposes updates weekly.
