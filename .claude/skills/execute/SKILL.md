---
name: execute
description: Takes a GitHub issue in this repo from pick-up to a draft PR ready for testing, through explore, plan, execute, review and testing steps. Use when the user runs /execute with an issue number such as #38.
argument-hint: "#<issue-number>"
disable-model-invocation: true
---

# Execute an issue

Work issue `$ARGUMENTS` through to a draft PR the user can test. Do the steps in order and don't skip the plan approval.

## 1. Pick up the ticket

- Read the issue and its comments: `gh issue view <number> --comments`.
- Find its project item and status: `gh issue view <number> --json projectItems`.
- If the status isn't already **In progress**, set it. Look up the IDs with `gh project field-list <project-number> --owner SlazengerV100 --format json` and `gh project item-list <project-number> --owner SlazengerV100 --format json`, then `gh project item-edit --project-id <id> --id <item-id> --field-id <status-field-id> --single-select-option-id <in-progress-option-id>`.
- If the issue isn't in a project, say so and carry on.

## 2. Explore

Get familiar with the code the issue touches. Skip this when the context already covers it.

## 3. Plan

- List what you're going to do and any open questions.
- Ask the open questions with AskUserQuestion.
- Then ask with AskUserQuestion whether the plan is good to go, with the options **Execute** and **Changes needed**. On **Changes needed**, revise the plan and ask again.

## 4. Execute

- Create a worktree for a `<type>/<short-name>` branch, such as `fix/metric-chart-axis`.
- Follow the `code-commenting` skill for every comment and the `commit-messages` skill for every commit.

## 5. Unit tests

Cover backend changes with unit tests and run them (`npm run test` in `backend`, scoped to the touched files).

## 6. Review

Once the unit tests pass, push the branch and open a draft PR that closes the issue (`Closes #<number>` in the body): `gh pr create --draft`. The title follows `commit-messages`; the body follows `pr-description`. CI runs the full test suite on the PR.

## 7. Manual testing

- **Frontend**: the user tests by hand. Run the app (below) and give them the URL and what to check.
- **Integration**: if the change needs it, run the app and exercise it end to end.

### Running the app

A worktree has no `.env` files, and you mustn't read or copy them, so `npm run dev` fails there. Run the worktree's Docker image instead, mounting the data folder from the main checkout:

```sh
HOST_DATA_FOLDER=~/Repos/Corps-Visualisation-Tool/data docker compose -p <short-name> up -d --build
```

- Run it from the worktree root, naming the Compose project after the branch's short name so it doesn't clash with other branches' containers.
- The app is served at http://localhost:8080. The image includes the built frontend, so there are no separate servers.
- The API answers 503 while the data loads. Wait until `curl -s -o /dev/null -w '%{http_code}' localhost:8080/api/catalogue` returns `200`, then open the app in the user's default browser with `open http://localhost:8080`.
- The container listens on host port 8080, so only one runs at a time. If the port is taken, check `docker ps` and ask before stopping another branch's container.
- After a code change, run the same command again to rebuild.
- Tell the user how to stop it: `docker compose -p <short-name> down`, from the worktree.

The user then merges the PR and deploys the image to dev by hand.
