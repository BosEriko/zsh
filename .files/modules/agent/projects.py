import argparse
import json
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


def indexes():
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
        yield fields, index.parent


def registry():
    for fields, memory in indexes():
        yield fields.get("path", str(memory.relative_to(projects))), fields.get("remote", ""), memory


def available():
    found = []
    entries = list(indexes())
    for fields, memory in entries:
        path, identity = fields.get("path"), fields.get("remote", "")
        directory = home / (path or "")
        if not path or not directory.is_dir():
            continue
        root = repository(directory)
        if root and not root.samefile(directory):
            continue
        if (remote(root) if root else "") != identity:
            continue
        if any(other != memory and (item.get("path") == path or (identity and item.get("remote") == identity)) for item, other in entries):
            continue
        found.append({"name": str(memory.relative_to(projects)), "path": str(directory.resolve()), "memory": str(memory)})
    return found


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
    parser = argparse.ArgumentParser(description="List shared project memory, check a checkout or list the projects available on this computer.")
    parser.add_argument("command", choices=["list", "check", "available"], nargs="?", default="list")
    parser.add_argument("directory", type=Path, nargs="?", default=Path.cwd())
    args = parser.parse_args()
    if args.command == "check":
        check(args.directory)
    elif args.command == "available":
        print(json.dumps(available()))
    else:
        for path in sorted({entry[0] for entry in registry()}):
            print("~/" if path == "." else Path("~") / path)
