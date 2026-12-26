// Fetches public GitHub numbers for the profile cards.
// Writes profile/data/github.json. With no token it prints a note and exits 0,
// so the cards fall back to their sample data.
import fs from 'node:fs/promises';
import path from 'node:path';
import { existsSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PROFILE = path.join(ROOT, 'profile');
const OUT_DIR = path.join(PROFILE, 'data');
const OUT = path.join(OUT_DIR, 'github.json');

const config = JSON.parse(await fs.readFile(path.join(PROFILE, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;

if (!token) {
  console.log('No GITHUB_TOKEN set: skipping fetch. Cards will use sample data.');
  process.exit(0);
}

const login = config.username;
const now = new Date();
const from = new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), now.getUTCDate()));

const query = `
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    name
    login
    followers { totalCount }
    repositories(first: 100, ownerAffiliations: [OWNER], isFork: false,
                 orderBy: { field: PUSHED_AT, direction: DESC }) {
      totalCount
      nodes {
        name
        isPrivate
        stargazerCount
        primaryLanguage { name color }
        languages(first: 8, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      totalPullRequestReviewContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays { date contributionCount weekday }
        }
      }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'abu-1221-profile-cards',
  },
  body: JSON.stringify({ query, variables: { login, from: from.toISOString(), to: now.toISOString() } }),
});

if (!res.ok) {
  console.error(`GitHub API returned ${res.status}: ${await res.text()}`);
  process.exit(1);
}

const payload = await res.json();
if (payload.errors) {
  console.error('GitHub API errors:', JSON.stringify(payload.errors));
  process.exit(1);
}

const user = payload.data.user;
const repos = user.repositories.nodes.filter(Boolean);

const stars = repos.reduce((sum, r) => sum + (r.stargazerCount || 0), 0);

// Language share by bytes across his own repos.
const langBytes = new Map();
for (const repo of repos) {
  for (const edge of repo.languages?.edges || []) {
    const name = edge.node.name;
    const entry = langBytes.get(name) || { name, color: edge.node.color || '#8b949e', size: 0 };
    entry.size += edge.size || 0;
    langBytes.set(name, entry);
  }
}
const totalBytes = [...langBytes.values()].reduce((sum, l) => sum + l.size, 0) || 1;
const languages = [...langBytes.values()]
  .sort((a, b) => b.size - a.size)
  .map((l) => ({ name: l.name, color: l.color, percent: +((l.size / totalBytes) * 100).toFixed(2) }));

const days = [];
for (const week of user.contributionsCollection.contributionCalendar.weeks) {
  for (const day of week.contributionDays) {
    days.push({ date: day.date, count: day.contributionCount, weekday: day.weekday });
  }
}

const data = {
  fetchedAt: new Date().toISOString(),
  login: user.login,
  name: user.name,
  followers: user.followers.totalCount,
  stats: {
    commits: user.contributionsCollection.totalCommitContributions,
    prs: user.contributionsCollection.totalPullRequestContributions,
    issues: user.contributionsCollection.totalIssueContributions,
    stars,
    repos: user.repositories.totalCount,
  },
  languages,
  calendar: {
    total: user.contributionsCollection.contributionCalendar.totalContributions,
    days,
  },
  repoCount: repos.length,
};

await fs.mkdir(OUT_DIR, { recursive: true });
await fs.writeFile(OUT, JSON.stringify(data, null, 2) + '\n');
console.log(`Wrote ${path.relative(ROOT, OUT)}: ${data.calendar.total} contributions, ${languages.length} languages.`);
