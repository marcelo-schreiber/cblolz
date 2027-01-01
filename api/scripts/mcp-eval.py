#!/usr/bin/env python3
"""How often an assistant answers right with the MCP server, on evals/mcp.toml.

Codex (signed in with ChatGPT) asks the questions with the two tools of cblolz and nothing else: no
shell, no web, no settings of this machine. It spends the subscription's use, not API credit. Point
it at a local server, never at the live site, whose limits on everyone it would use up:

  docker run --rm -p 127.0.0.1:18080:8080 -e EMPIRIOLABS_API_KEY=x -e LLM_BASE_URL=http://127.0.0.1:9 \\
    -e MCP_ENABLED=true -e MCP_PERMINUTE=100000 -e MCP_PERHOUR=100000 -e MCP_WORKPERMINUTE=1h \\
    -e MCP_HEAVYCHARGE=0s -e MCP_SLOTWAIT=60s -e MCP_REQUESTSPERMINUTE=100000 -e MCP_BYTESPERDAY=10GB cblolz:dev
  scripts/mcp-eval.py                       # the guide of that server
  scripts/mcp-eval.py --guide my-guide.md   # another one, to compare; an empty file is no guide

Writes each answer and its SQL to evals/report/ (not in git). Read them all: a right answer in words
the check does not know counts as wrong, and one that swaps two names it looks for can count as right.
"""

import argparse
import concurrent.futures
import http.server
import json
import pathlib
import re
import subprocess
import tempfile
import threading
import tomllib
import unicodedata
import urllib.error
import urllib.request

API = pathlib.Path(__file__).resolve().parent.parent
OFF = ["shell_tool", "unified_exec", "apps", "plugins", "browser_use", "computer_use"]
OFF += ["image_generation", "hooks", "goals"]


def plain(text):
    text = unicodedata.normalize("NFD", text.lower().replace("ø", "o").replace("*", ""))
    return "".join(c for c in text if unicodedata.category(c) != "Mn")


def numbers(text):
    """Every number of the text; "8.773" is both 8.773 and 8773, as languages disagree."""
    for token in re.findall(r"\d+(?:[.,]\d+)*", text):
        yield float(re.sub(r"[.,]", "", token))
        parts = re.split(r"[.,]", token)
        if len(parts) > 1:
            yield float("".join(parts[:-1]) + "." + parts[-1])


def times(text):
    """Every time of the text, in seconds."""
    for h, m, s in re.findall(r"(?:(\d+):)?(\d+):(\d\d)", text):
        yield int(h or 0) * 3600 + int(m) * 60 + int(s)
    for m, s in re.findall(r"(\d+) ?(?:minut[oe]s?|mins?|m)\.? ?(?:e |and )?(\d+) ?s", text):
        yield int(m) * 60 + int(s)
    for m in re.findall(r"(\d+(?:[.,]\d+)?) ?(?:minuto|minute|min)", text):
        yield float(m.replace(",", ".")) * 60
    for s in re.findall(r"(\d+(?:[.,]\d+)?) ?(?:s\b|seg|sec)", text):
        yield float(s.replace(",", "."))


def says(answer, wanted):
    if isinstance(wanted, list):
        return any(says(answer, choice) for choice in wanted)
    if isinstance(wanted, str):
        return re.search(rf"\b{re.escape(plain(wanted))}\b", answer) is not None
    if isinstance(wanted, int):
        return wanted in numbers(answer)
    found = times(answer) if "time" in wanted else numbers(answer)
    value = wanted.get("time", wanted.get("number"))
    return any(abs(n - value) <= wanted["tolerance"] for n in found)


def proxy(upstream, guide):
    """A server in front of the real one that changes the guide in get_schema."""

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            body = self.rfile.read(int(self.headers["Content-Length"]))
            headers = {k: v for k, v in self.headers.items() if k.lower() in ("accept", "content-type")}
            try:
                reply = urllib.request.urlopen(urllib.request.Request(upstream, body, headers))
            except urllib.error.HTTPError as error:
                reply = error
            data, status = reply.read(), reply.status
            if b'"get_schema"' in body:
                message = json.loads(data)
                content = message["result"]["content"][0]
                tables = content["text"].index("# Tables\n") + len("# Tables\n")
                content["text"] = guide + content["text"][tables:]
                data = json.dumps(message).encode()
            self.answer(status, data, reply.headers.get("Content-Type"))

        def do_GET(self):
            self.answer(405, b"{}", "application/json")

        def answer(self, status, data, kind):
            self.send_response(status)
            if kind:
                self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_port}/mcp"


def ask(url, model, effort, question):
    with tempfile.TemporaryDirectory() as empty:
        command = ["codex", "exec", "--ignore-user-config", "--ignore-rules", "--ephemeral", "--json"]
        command += ["--skip-git-repo-check", "--web-search", "disabled", "--no-subagents"]
        command += ["--no-read-memories", "-s", "read-only", "-C", empty, "-m", model]
        command += ["--effort", effort]
        command += [part for feature in OFF for part in ("--disable", feature)]
        command += ["-c", f'mcp_servers.cblolz.url="{url}"']
        command += ["-c", 'mcp_servers.cblolz.default_tools_approval_mode="approve"', question]
        run = subprocess.run(
            command, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=600
        )
    answer, queries, tokens = None, [], 0
    for line in run.stdout.splitlines():
        event = json.loads(line)
        item = event.get("item", {})
        if event["type"] == "turn.completed":
            tokens = event["usage"]["input_tokens"] + event["usage"]["output_tokens"]
        if event["type"] != "item.completed":
            continue
        if item["type"] == "agent_message":
            answer = item["text"]
        if item["type"] == "mcp_tool_call" and item["tool"] == "run_query":
            result = item.get("result") or {"content": [{"text": str(item.get("error"))}]}
            text = result["content"][0]["text"]
            queries.append((item["arguments"].get("sql", ""), text, text.startswith("{")))
    if answer is None:
        raise RuntimeError(run.stdout[-500:] + run.stderr[-500:])
    return answer, queries, tokens


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:18080/mcp")
    parser.add_argument("--guide", type=pathlib.Path, help="in place of the server's")
    parser.add_argument("--model", default="gpt-6-luna")
    parser.add_argument("--effort", default="medium")
    parser.add_argument("--ids", help="only these, comma-separated")
    parser.add_argument("--parallel", type=int, default=4)
    args = parser.parse_args()
    questions = tomllib.loads((API / "evals/mcp.toml").read_text())["questions"]
    if args.ids:
        questions = [q for q in questions if q["id"] in args.ids.split(",")]
    url = proxy(args.url, args.guide.read_text()) if args.guide else args.url

    def grade(question):
        answer, queries, tokens = ask(url, args.model, args.effort, question["question"])
        missing = [w for w in question["expect"] if not says(plain(answer), w)]
        return question, answer, queries, tokens, missing

    name = f"mcp-{args.guide.stem}" if args.guide else "mcp"
    with concurrent.futures.ThreadPoolExecutor(args.parallel) as pool:
        results = list(pool.map(grade, questions))
    right = sum(not missing for *_, missing in results)
    refused = sum(not ok for _, _, queries, _, _ in results for _, _, ok in queries)
    calls = sum(len(queries) for _, _, queries, _, _ in results)
    tokens = sum(tokens for _, _, _, tokens, _ in results)
    summary = f"{right} of {len(results)} right, {calls} queries ({refused} refused or failed), {tokens} tokens"
    report = [f"# {name}, {args.model} ({args.effort})", "", summary]
    for question, answer, queries, _, missing in results:
        mark = "FAIL, missing " + json.dumps(missing, ensure_ascii=False) if missing else "PASS"
        print(f"{question['id']}: {mark} ({len(queries)} queries)")
        report += ["", f"## {question['id']}: {mark}", "", question["question"], "", answer]
        for sql, result, _ in queries:
            report += ["", "```sql", sql, "```", "", result[:600]]
    print(summary)
    out = API / "evals/report" / f"{name}.md"
    out.parent.mkdir(exist_ok=True)
    out.write_text("\n".join(report) + "\n")
    print(out)


if __name__ == "__main__":
    main()
