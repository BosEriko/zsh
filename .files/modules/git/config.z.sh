# ========================================================================== [Configuration] ===== #

GIT_HELP_MESSAGE="

    This is a helper showing all your Git custom commands.


    Usage: g [option] [parameter]

${B_GREEN}
    Options:                    Description:
${RESET}

    a, add                      Interactively add files
    ab, about                   Apply ABOUT.md and TOPICS.json to the GitHub repository
    b                       Alias for branch
    bd, branch-delete           Delete a branch locally and remotely
    bnc, branch-name-copy       Copy the current branch name to clipboard
    cl, clone                   Clone a repository, choosing which SSH key to use
    cmc, commit-message-copy    Copy the latest commit message to clipboard
    c                           Alias for commit
    cp                          Alias for cherry-pick
    co                          Alias for checkout
    cr, create                  Print links to create a repo on GitHub, GitLab and Bitbucket
    d                           Alias for diff
    dt                          Alias for difftool
    e, emoji                    Show the list of Gitmojis
    g, go                       Instantly add, commit and push
    graph                       Show graph of branches
    h, help                     Show the list of custom Git commands
    lg                          Show log (Changes on all commits)
    lol                         Show log (Single line presentation)
    ls                          Alias for ls-files
    pl                          Alias for pull
    ps                          Alias for push
    pa, push-automatic          Push to the current branch automatically
    r, rework                   Stash and clean the extra files
    re                          Alias for reset
    rv, review                  Review the current branch against main/master or a given branch
    rl                          List versions
    s                           Alias for status
    sc, sync                    Sync all remote repositories
    so, set-origin              Set the origin path
    st                          Alias for stash
    t, tag                      Tag and push
    w, wtf                      Commit with an automated message

"
g() {
  if [ "$1" = "h" ] || [ "$1" = "help" ]; then
    git-help
  elif [ "$1" = "a" ] || [ "$1" = "add" ]; then
    git-add
  elif [ "$1" = "ab" ] || [ "$1" = "about" ]; then
    git-about
  elif [ "$1" = "r" ] || [ "$1" = "rework" ]; then
    git-rework
  elif [ "$1" = "g" ] || [ "$1" = "go" ]; then
    git-go $2
  elif [ "$1" = "w" ] || [ "$1" = "wtf" ]; then
    git-wtf
  elif [ "$1" = "e" ] || [ "$1" = "emoji" ]; then
    git-emoji
  elif [ "$1" = "bnc" ] || [ "$1" = "branch-name-copy" ]; then
    git-branch-name-copy
  elif [ "$1" = "cl" ] || [ "$1" = "clone" ]; then
    git-clone $2
  elif [ "$1" = "cr" ] || [ "$1" = "create" ]; then
    git-create
  elif [ "$1" = "pa" ] || [ "$1" = "push-automatic" ]; then
    git-push-automatic
  elif [ "$1" = "cmc" ] || [ "$1" = "commit-message-copy" ]; then
    git-commit-message-copy
  elif [ "$1" = "bd" ] || [ "$1" = "branch-delete" ]; then
    git-branch-delete $2
  elif [ "$1" = "so" ] || [ "$1" = "set-origin" ]; then
    git-set-origin
  elif [ "$1" = "sc" ] || [ "$1" = "sync" ]; then
    git-sync $2
  elif [ "$1" = "t" ] || [ "$1" = "tag" ]; then
    git-tag $2
  elif [ "$1" = "rv" ] || [ "$1" = "review" ]; then
    git-review $2
  else
    git $@
  fi
}

# Rework
git-rework() {
  git reset
  git checkout .
  git clean -fd
}

# Help
git-help() {
  (
    cd ~
    figlet 'Save time!' | lolcat && echo -e $GIT_HELP_MESSAGE
  )
}

# Go
git-go() {
  if [ -n "$1" ]; then
    git add .
    git commit -m "$1" || return 1
    git push -u origin HEAD
    return 0
  fi

  if [ -z "$(git status --porcelain)" ]; then
    echo "Nothing to commit."
    return 1
  fi

  local prompt="Use the commit skill to write a commit message for the currently uncommitted changes in this repository (staged and unstaged). Do not run git add or git commit. The commit message must be a single line only, with no body, bullet points, or explanation: just the Gitmoji and an imperative summary, at most 72 characters. Output the commit message wrapped exactly between the markers <<<COMMIT_MESSAGE>>> and <<<END_COMMIT_MESSAGE>>>, each on their own line, with nothing else before, after, or between those markers besides the message itself."
  local raw message provider
  for provider in claude codex; do
    if [ "$provider" = "claude" ]; then
      raw=$(claude -p "$prompt" \
        --permission-mode acceptEdits \
        --allowedTools "Bash(git status:*),Bash(git diff:*),Bash(git log:*)") || raw=""
    else
      echo "Claude could not generate a commit message. Trying Codex..."
      raw=$(codex exec --sandbox read-only "$prompt" </dev/null 2>/dev/null) || raw=""
    fi

    message=$(print -r -- "$raw" | sed -n '/<<<COMMIT_MESSAGE>>>/,/<<<END_COMMIT_MESSAGE>>>/p' | grep -v '<<<COMMIT_MESSAGE>>>\|<<<END_COMMIT_MESSAGE>>>')
    if [ -n "${message//[[:space:]]/}" ]; then
      break
    fi
    message=""
  done

  message="${message%%$'\n'*}"
  if ((${#message} > 72)); then
    message="${message:0:72}"
  fi

  if [ -z "$message" ]; then
    echo "Could not generate a commit message."
    return 1
  fi

  echo "Proposed commit message:"
  echo "$message"
  echo "Continue with this commit? (Ctrl-C to abort, or press enter to continue)"
  read

  git add .
  git commit -m "$message" || return 1
  git push -u origin HEAD
}

# WTF
git-wtf() {
  git commit -m "[AUTO] $(curl -s http://whatthecommit.com/index.txt)"
}

# emoji
git-emoji() {
  gitmoji -c
}

# Push Automatically
git-push-automatic() {
  BRANCH_NAME=$(git branch --show-current)
  git push origin $BRANCH_NAME
}

# Branch Name Copy
git-branch-name-copy() {
  local branch_name=$(git branch --show-current)
  case "$OS_TYPE" in
  mac) printf '%s' "$branch_name" | pbcopy ;;
  win) printf '%s' "$branch_name" | clip.exe ;;
  *) printf '%s' "$branch_name" | xclip -selection clipboard ;;
  esac
  echo "Branch name has been copied."
}

# Clone
git-clone() {
  local repo="$1"

  if [ -z "$repo" ]; then
    echo "Please specify the git slug [e.g.: BosEriko/config]:"
    read repo
  fi

  if [ -z "$repo" ]; then
    echo "No repository specified."
    return 1
  fi

  # Normalize a full URL (git@host:org/repo.git or https://host/org/repo.git) down to org/repo
  case "$repo" in
  git@*:*)
    repo="${repo#*:}"
    ;;
  *://*/*)
    repo="${repo#*://*/}"
    ;;
  esac
  repo="${repo%.git}"

  local -a pubkeys
  pubkeys=("$HOME"/.ssh/id_rsa_*.pub(N))

  local identifier="default"

  if [[ ${#pubkeys[@]} -gt 0 ]]; then
    echo "default  (git@github.com:...)"

    local pub
    for pub in "${pubkeys[@]}"; do
      identifier="${${pub:t}#id_rsa_}"
      identifier="${identifier%.pub}"
      echo "$identifier  (git@github.${identifier}:...)"
    done

    echo "Please specify the identifier to clone with [e.g.: bos, or 'default']:"
    read identifier
    [ -z "$identifier" ] && identifier="default"

    if [ "$identifier" != "default" ] && [ ! -f "$HOME/.ssh/id_rsa_${identifier}.pub" ]; then
      echo "No key found for '$identifier'."
      return 1
    fi
  fi

  local host="github.com"
  [ "$identifier" != "default" ] && host="github.${identifier}"

  git clone "git@${host}:${repo}.git"
}

# Latest Commit Message Copy
git-commit-message-copy() {
  LAST_COMMIT_MESSAGE=$(git log -1 --pretty=%B)
  echo -n "$LAST_COMMIT_MESSAGE" | clip.exe
  echo "Latest commit message has been copied."
}

# Branch Delete
git-branch-delete() {
  if [ -z "$1" ]; then
    echo "Please specify a branch"
  else
    git branch -D "$1"
  fi
}

# Create
git-create() {
  echo "GitHub:    https://github.com/new"
  echo "GitLab:    https://gitlab.com/projects/new"
  echo "Bitbucket: https://bitbucket.org/repo/create"
}

# Set Origin
git-set-origin() {
  echo "Please specify the git slug [e.g.: BosEriko/config]:"
  read git_slug && git remote rm origin
  git remote add origin git@github.com:${git_slug}.git
  git remote add github git@github.com:${git_slug}.git
  git remote add gitlab git@gitlab.com:${git_slug}.git
  git remote add bitbucket git@ssh.bitbucket.org:${git_slug}.git
  git remote set-url --add --push origin git@github.com:${git_slug}.git
  git remote set-url --add --push origin git@gitlab.com:${git_slug}.git
  git remote set-url --add --push origin git@ssh.bitbucket.org:${git_slug}.git
  git remote -v
}

# Sync
git-sync() {
  if [ -z "$1" ]; then
    echo "Please specify a branch"
  else
    git pull origin $1
    git push origin $1
  fi
}

# Tag
git-tag() {
  if [ -z "$1" ]; then
    echo "Please specify a release name"
  else
    echo "Do you want to tag and push '$1'? (Ctrl-C to abort, or press enter to continue)"
    read
    git tag $1 -a
    git push origin $1
  fi
}

# Review
git-review() {
  local base="$1"

  if [ -z "$base" ]; then
    local candidate
    for candidate in main master; do
      if git rev-parse --verify -q "$candidate" >/dev/null || git rev-parse --verify -q "origin/$candidate" >/dev/null; then
        base="$candidate"
        break
      fi
    done
  fi

  if [ -z "$base" ]; then
    echo "Could not find a main or master branch. Please specify a branch."
    return 1
  fi

  if ! git rev-parse --verify -q "$base" >/dev/null; then
    if git rev-parse --verify -q "origin/$base" >/dev/null; then
      base="origin/$base"
    else
      echo "Branch '$base' does not exist."
      return 1
    fi
  fi

  git diff "$base...HEAD" | delta --side-by-side --line-numbers --navigate
}

# Interactive Add
git-add() {
  git add -N .
  git add -p
  git status
}

# About
git-about() {
  if [ ! -f ABOUT.md ] || [ ! -f TOPICS.json ]; then
    echo "ABOUT.md and TOPICS.json must exist in the current directory."
    return 1
  fi

  if ! jq -e 'type == "array" and all(type == "string")' TOPICS.json >/dev/null 2>&1; then
    echo "TOPICS.json must be a JSON array of strings."
    return 1
  fi

  local repository
  repository=$(gh repo view --json nameWithOwner -q .nameWithOwner) || return 1
  local description=$(awk '/^## Description/{found=1; next} /^## /{found=0} found' ABOUT.md | sed '/^[[:space:]]*$/d' | paste -sd ' ' -)
  local website=$(awk '/^## Website/{found=1; next} /^## /{found=0} found' ABOUT.md | sed '/^[[:space:]]*$/d' | head -n 1)
  local -a listed managed current add_topics remove_topics
  listed=(${(f)"$(jq -r '.[]' TOPICS.json)"})
  local managed_filter='keys[] | select(. != "product" and . != "project")'
  if (( ${listed[(Ie)product]} || ${listed[(Ie)project]} )); then
    managed_filter='keys[]'
  fi
  managed=(${(f)"$(curl -s https://raw.githubusercontent.com/BosEriko/BosEriko/refs/heads/master/topics.json | jq -r "$managed_filter")"})
  current=(${(f)"$(gh repo view --json repositoryTopics -q '.repositoryTopics[].name')"})

  local topic
  for topic in "${listed[@]}"; do
    (( ${current[(Ie)$topic]} )) || add_topics+=("$topic")
  done
  for topic in "${managed[@]}"; do
    if (( ${current[(Ie)$topic]} )) && ! (( ${listed[(Ie)$topic]} )); then
      remove_topics+=("$topic")
    fi
  done

  echo "Repository:     $repository"
  echo "Description:    $description"
  echo "Website:        ${website:-(none)}"
  echo "Add topics:     ${(j:, :)add_topics:-(none)}"
  echo "Remove topics:  ${(j:, :)remove_topics:-(none)}"
  echo "Apply these changes? (Ctrl-C to abort, or press enter to continue)"
  read

  local -a arguments
  arguments=(--description "$description" --homepage "$website")
  for topic in "${add_topics[@]}"; do
    arguments+=(--add-topic "$topic")
  done
  for topic in "${remove_topics[@]}"; do
    arguments+=(--remove-topic "$topic")
  done

  gh repo edit "$repository" "${arguments[@]}"
}
