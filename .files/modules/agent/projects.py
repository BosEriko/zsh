import argparse
import os
import re
import subprocess
from pathlib import Path
from urllib.parse import urlsplit


home = Path.home().resolve()
projects = Path(os.environ.get("AGENT_PROJECTS_DIR") or home / "Documents/Notes/Agent/Projects")


def git(directory, option):
    result = subprocess.run(
        ["git", "-C", directory, *option], capture_output=True, text=True
    )
    return result.stdout.rstrip("\n") if result.returncode == 0 else ""


def repository(directory):
    root = git(directory, ["rev-parse", "--show-toplevel"])
    while root:
        parent = git(root, ["rev-parse", "--show-superproject-working-tree"])
        if not parent:
            return Path(root).resolve()
        root = parent


def remote(root):
    url = git(root, ["remote", "get-url", "origin"])
    if not url:
        return ""
    if "://" not in url:
        url = re.sub(r"^(?:[^/@:]+@)?([^/:]+):", r"ssh://\1/", url)
    parsed = urlsplit(url)
    if parsed.scheme not in {"https", "http", "ssh", "git"} or not parsed.hostname:
        return None
    host = parsed.hostname
    if parsed.port and parsed.port != {"https": 443, "http": 80, "ssh": 22, "git": 9418}[parsed.scheme]:
        host += f":{parsed.port}"
    return host + re.sub(r"\.git$", "", parsed.path.rstrip("/"))


def portable(root):
    return str(root.relative_to(home) if root == home or home in root.parents else root)


def registry():
    for index in sorted(projects.rglob("INDEX.md")):
        if index.resolve() != index:
            continue
        lines = index.read_text().splitlines()
        fields = {}
        if lines[:1] == ["---"]:
            for line in lines[1:]:
                if line == "---":
                    break
                key, _, value = line.partition(":")
                fields[key] = value.strip().strip("\"'")
        path = fields.get("path", str(index.parent.relative_to(projects)))
        yield path, fields.get("remote", ""), index.parent


def check(directory):
    if not directory.is_dir():
        raise SystemExit("Directory does not exist.")
    root = repository(directory)
    path = portable(root or directory.resolve())
    identity = remote(root) if root else ""
    if identity is None:
        raise SystemExit("Unsupported origin URL. Verify the repository manually.")
    print(f"Current path: {path}\nRemote: {identity or '(none)'}")
    entries = list(registry())
    matches = [entry for entry in entries if identity and entry[1] == identity]
    local = [entry for entry in entries if entry[0] == path]
    if len(matches) > 1 or len(local) > 1 or (local and local[0][1] != identity):
        raise SystemExit("Conflicting mappings. Confirm the project before using memory.")
    if not (matches or local):
        print("Unregistered project")
        return
    registered, _, memory = (matches or local)[0]
    print(f"Memory: {portable(memory)}")
    if registered != path:
        print(f"Registered path: {registered}")
        print("Choose whether to move the checkout, update the mapping, keep both paths or ignore.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="List shared project memory or check a checkout.")
    parser.add_argument("command", choices=["list", "check"], nargs="?", default="list")
    parser.add_argument("directory", type=Path, nargs="?", default=Path.cwd())
    args = parser.parse_args()
    if args.command == "check":
        check(args.directory)
    else:
        for path in sorted({entry[0] for entry in registry()}):
            print("~/" if path == "." else Path("~") / path)
