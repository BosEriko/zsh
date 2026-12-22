# Zsh (Shell)
This is my personal configuration for Zsh. Feel free to use it or fork it.

## Sync the repository
To start you must first sync the home directory. Run the command below to do so.
```sh
curl -fsSL https://raw.githubusercontent.com/BosEriko/zsh/HEAD/install.sh | sh
```

## Setup Environment Variables
Before running the installation script you first need to setup a few things. Run the command below to setup your environment variables.
```sh
cp "$HOME/example.env.z.sh" "$HOME/env.z.sh" && nano "$HOME/env.z.sh"
```

## Installation
After setting up the variables you can now restart your terminal to start installing.
```sh
source "$HOME/.zshrc"
```

## Agent setup

Startup loads the directory, Git, Notes and agent modules first, in the order set by `MODULE_PRIORITY` in `$HOME/.zsh/source.z.sh`. The Notes checkout requires access to `BosEriko/obsidian`. For an existing machine, sync Notes before updating zsh. If setup reports missing configuration, check the vault and open a new terminal to retry.

Edit global instructions in `$HOME/Documents/Notes/Agent/AGENTS.md` and custom skills in `$HOME/Documents/Notes/Agent/Skills/<name>/SKILL.md`. Review and sync these changes manually. Terminal startup refreshes the links under `$HOME/.agents/` for Codex, Claude and OpenCode. It preserves conflicting local files and provider-managed skills. Restart agent sessions to pick up changes. Project-specific configuration remains in `$HOME/.config/agents`.
