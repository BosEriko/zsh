---
name: publish
description: Generate or refresh the portfolio files of a BosEriko repository (PORTFOLIO.md, COVER.png, ABOUT.md, TOPICS.json) that boseriko.com and the GitHub About section read from, then commit them. Use when the user asks to prepare a repository for the portfolio or invokes /publish.
disable-model-invocation: true
---

# Portfolio

Prepares the current repository for boseriko.com by writing up to four files at the repository root and committing them.

| File | Purpose |
|---|---|
| `PORTFOLIO.md` | Write-up shown on the repository's page on boseriko.com |
| `COVER.png` | Cover image shown on cards and the repository page |
| `ABOUT.md` | Description and website for the GitHub About section |
| `TOPICS.json` | Topics for the GitHub Topics section |

`ABOUT.md` and `TOPICS.json` are applied to GitHub with `git-about`. Ask the user with a selection whether to run it now or they will run it themselves later — never run it without asking.

## Workflow

1. Confirm the current directory is the root of a Git repository. Stop if it is not.
2. Ask the user with a multi-select which files to work on, with one option per file: **Regenerate `<file>`** when it already exists at the repository root, otherwise **Create `<file>`**. List them in this order: `PORTFOLIO.md`, `COVER.png`, `ABOUT.md`, `TOPICS.json`. Wait for the answer before continuing, and stop if nothing is selected. Only the selected files are written in the steps below.
3. Check for `gh`:
   ```sh
   command -v gh
   ```
   If it is missing, ask the user whether the skill may install it with `brew install gh`. Stop if they decline.
4. Read the repository metadata:
   ```sh
   gh repo view --json nameWithOwner,description,homepageUrl,defaultBranchRef,repositoryTopics
   ```
5. Only when `TOPICS.json` is selected, check `repositoryTopics` for an existing `product` or `project` topic.
   - If one exists, ask the user whether to **keep existing** (name the one that is set), or switch to **product** (something they work on constantly) / **project** (something they work on every now and then). List "keep existing" first.
   - If neither exists, ask the user whether the repository is a **product** or a **project**.
   Wait for the answer before continuing, and never decide it yourself.
6. Study the repository: README, package or dependency manifests (`package.json`, `Gemfile`, `mix.exs`, `composer.json`, …), configuration files, folder structure, and the source code. Base every statement on what the repository actually contains.
7. Write the selected files as described below, replacing any existing versions. Leave the files that were not selected untouched. When a selected file needs a value from one that was not selected (`COVER.png` uses the website and first sentence of `ABOUT.md` and the topics in `TOPICS.json`), read it from the existing file; if that file does not exist, work the value out with the same rules without writing the file.
8. Commit the files as described below.
9. Report what was written, the chosen topics when `TOPICS.json` was written, and whether `COVER.png` is a screenshot, an existing image, or a branded card when it was written.
10. Only when `ABOUT.md` or `TOPICS.json` was written and both files exist, ask the user with a selection, the same way as the product/project question, whether to apply them to GitHub with `git-about`. Offer **run `git-about` now** (listed first) and **I'll run it myself later**. Run it only if they choose to run it now.
11. Ask the user with a selection, the same way, whether to push the commit with `git-push-automatic`. Offer **run `git-push-automatic` now** (listed first) and **I'll push it myself later**. Run it only if they choose to run it now.

## PORTFOLIO.md

Written for visitors of boseriko.com, not for developers.

```markdown
# <Product name>

<Two or three plain sentences: what it is and who it is for.>

---

## <What it does>

- <Feature, described by what the user gets>

## <Another relevant section>

...
```

- Use the product's real name as the title, not the repository slug, when it has one.
- Use `##` sections with short bullet lists. Choose section names that fit the project.
- Describe features by what they let people do.
- Do not include installation steps, setup, commands, badges, images, or links to the repository.
- Do not invent features, users, or metrics.

## ABOUT.md

Use exactly this format:

```markdown
# About

## Description

<description>

## Website

<url>
```

- The description must be at most 350 characters.
- Write it as short, complete sentences separated by `. `. The resume on boseriko.com turns each sentence into a bullet point.
- The first sentence must stand on its own; project cards only show the first two lines.
- For the website, use the first of these that is live:
  1. The GitHub homepage URL.
  2. The GitHub Pages URL (`gh api repos/{owner}/{repo}/pages --jq .html_url`) or the domain in a `CNAME` file.
  3. A live URL in the repository: site URL settings in configuration files, `homepage` in `package.json`, or a link in the README.
  4. The registry page when the repository is a published package, for example `https://www.npmjs.com/package/<name>`, `https://rubygems.org/gems/<name>`, or `https://hex.pm/packages/<name>`.
  5. Otherwise, ask the user for the URL. Leave the section empty only when the user confirms there is none.
- A URL is live only when it returns HTTP 200:
  ```sh
  curl -s -L -o /dev/null -w '%{http_code}' --max-time 20 <url>
  ```
- When asking the user, suggest the latest successful production deployment if there is one:
  ```sh
  gh api repos/{owner}/{repo}/deployments --jq '.[] | select(.environment | test("production"; "i")) | .statuses_url' | head -n 1 | xargs gh api --jq '[.[] | select(.state == "success")][0].environment_url'
  ```
  This is usually a per-deployment address such as `<project>-<hash>.vercel.app`, so never use it as the website without the user's confirmation.

## TOPICS.json

A JSON array of topic names, formatted exactly like this:

```json
[
  "product",
  "typescript",
  "react"
]
```

- Fetch the allowed topics every time:
  ```sh
  curl -s https://raw.githubusercontent.com/BosEriko/BosEriko/refs/heads/master/topics.json | jq -r 'keys[]'
  ```
- Only use keys from that file.
- Put the user's answer, `product` or `project`, first. Include exactly one of them.
- Include a topic only when the repository genuinely uses that technology.
- Do not add anything other than the topic names.
- Validate the file with `jq -e 'type == "array" and all(type == "string")' TOPICS.json`.

## COVER.png

A 1600×800 image. Both scripts download Chrome's headless shell to `~/.cache/portfolio-skill` on first use.

Look for an existing image that could already serve as the cover: a banner, screenshot, or logo linked from the README, elsewhere in the repository, or on the GitHub repository itself. Only count a result when it is a real, reachable image URL.

Ask the user with a selection how to produce `COVER.png`:
- **Use the existing image** — only offer this option when one was actually found, and list it first when it is offered.
- **Keep what we have now** — the current behavior described below (screenshot when live, otherwise a branded card).
- **Generate a branded card** — skip the screenshot and build the card directly.

Wait for the answer before continuing, and never decide it yourself.

### Use the existing image

```sh
curl -s -L -o COVER.png <image-url>
```

Look at the downloaded image and check it reads well as a cover before keeping it.

### Keep what we have now

When the website from `ABOUT.md` is a live site of the project, take a screenshot of it. When the website is empty but there is a live production deployment, take the screenshot of the deployment instead:

```sh
~/.agents/skills/publish/scripts/cover.sh <website-url> COVER.png
```

Look at the screenshot after taking it. If it shows an error page, a login wall, or a blank page, generate a branded card instead.

In every other case (no live site to screenshot, the website is a registry page, or the screenshot is unusable), generate a branded card.

### Generate a branded card

```sh
~/.agents/skills/publish/scripts/card.py \
  --name "<product name>" \
  --tagline "<first sentence of the ABOUT.md description>" \
  --label "<owner/repo>" \
  --topics $(jq -r '.[]' TOPICS.json) \
  --output COVER.png
```

Look at the card after generating it and check that the text is not cut off.

## Commit

- Stage only the portfolio files that were written, for example when only `PORTFOLIO.md` and `COVER.png` were selected:
  ```sh
  git add PORTFOLIO.md COVER.png
  ```
- Commit with a Gitmoji message that ends with today's date:
  ```sh
  git commit -m "📝 Update portfolio files ($(date +%F))"
  ```
- Do not include any other changes in the commit.
- Do not add yourself, an AI assistant, or any tool as an author or co-author, and do not add `Co-authored-by` lines.
- Do not push.
