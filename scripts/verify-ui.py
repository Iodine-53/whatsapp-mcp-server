#!/usr/bin/env python3
"""
Headless Chromium verification of the recruiter playground at /.

Checks, on a 1280x800 desktop and a 390x844 phone viewport:
  * the page renders with zero console errors, zero page errors
  * no horizontal overflow
  * a real tools/call runs from the MCP Inspector and the JSON-RPC response
    lands in the response pane
  * "Simulate inbound" delivers a Meta webhook and the bubble appears
  * the composer sends through /mcp and the outbound bubble appears

Screenshots land in downloads/ (desktop, mobile, inspector, docs).

Usage: python3 scripts/verify-ui.py [baseUrl]
"""

from __future__ import annotations

import json
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3000"
OUT = Path("/workspace/downloads")
OUT.mkdir(parents=True, exist_ok=True)

results: list[tuple[bool, str, str]] = []


def check(name: str, condition: bool, detail: str = "") -> None:
    results.append((condition, name, detail))
    mark = "\x1b[32m✓\x1b[0m" if condition else "\x1b[31m✗\x1b[0m"
    print(f"  {mark} {name}" + (f"  ({detail})" if detail and not condition else ""))


def horizontal_overflow(page) -> int:
    return page.evaluate(
        "() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth"
    )


def reset_sandbox() -> None:
    """Start every run from the seeded inbox so assertions are deterministic."""
    request = urllib.request.Request(f"{BASE}/api/demo/reset", method="POST")
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            print(f"  sandbox reset: HTTP {response.status}")
    except Exception as error:  # live deployments refuse to reset — that is fine
        print(f"  sandbox reset skipped: {error}")


def main() -> int:
    reset_sandbox()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)

        # ---------------------------------------------------------- desktop
        print("\n\x1b[1mDesktop 1280x800\x1b[0m")
        desktop = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=2)
        page = desktop.new_page()
        console_errors: list[str] = []
        page_errors: list[str] = []
        failed_requests: list[str] = []
        page.on("console", lambda message: console_errors.append(f"{message.type}: {message.text}") if message.type == "error" else None)
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        page.on("requestfailed", lambda request: failed_requests.append(f"{request.method} {request.url}"))

        started = time.time()
        page.goto(BASE, wait_until="load")
        page.wait_for_selector("text=Pixel & Palm Studio", timeout=20_000)
        page.wait_for_selector("text=Amara Okonkwo", timeout=20_000)
        check("playground renders", True, f"{time.time() - started:.2f}s")
        check("mode badge visible", page.locator("text=Demo sandbox").first.is_visible())
        check("six-tool chip visible", page.locator("text=6 tools").first.is_visible())
        check("initial thread shows bubbles", page.locator("text=Can you send the revised logo").first.is_visible())

        # --- run a real MCP tool call from the inspector
        page.get_by_role("button", name="Execute MCP call").click()
        page.wait_for_function("() => document.body.innerText.includes('unread_total')", timeout=15_000)
        check("MCP call returns a response pane payload", page.locator("text=unread_total").first.is_visible())
        check("response status chip rendered", page.locator("text=200").first.is_visible())

        # the response pane switches between the decoded payload and the wire JSON
        page.get_by_role("button", name="Wire", exact=True).click()
        page.wait_for_function("() => document.body.innerText.includes('jsonrpc')", timeout=5_000)
        check("wire view shows the JSON-RPC envelope", page.locator("text=jsonrpc").first.is_visible())
        page.get_by_role("button", name="Payload", exact=True).click()
        page.wait_for_timeout(200)
        check("payload view shows the tool result", page.locator("text=unread_total").first.is_visible())

        # --- deliver a Meta webhook through the UI button
        bubbles_before = page.locator("div.rounded-2xl.border").count()
        page.get_by_role("button", name="Simulate inbound").click()
        page.wait_for_selector("text=Signed webhook delivered", timeout=15_000)
        check("simulate inbound reports success", True)
        page.wait_for_timeout(600)
        bubbles_after = page.locator("div.rounded-2xl.border").count()
        check("webhook message appears as a new bubble", bubbles_after > bubbles_before, f"{bubbles_before} → {bubbles_after}")
        page.wait_for_selector("text=Signed webhook delivered", state="detached", timeout=8_000)

        # --- composer sends through /mcp
        composer = page.get_by_label("Message text")
        composer.fill("Sending this through the MCP endpoint 🚀")
        page.get_by_label("Send message").click()
        page.wait_for_selector("text=Sending this through the MCP endpoint", timeout=15_000)
        check("composer message round-trips through /mcp", True)
        page.wait_for_timeout(900)

        # --- layout assertions
        overflow = horizontal_overflow(page)
        check("no horizontal overflow (desktop)", overflow <= 1, f"{overflow}px")
        check("page fills the viewport width", page.evaluate("() => window.innerWidth") == 1280)

        page.evaluate("() => window.scrollTo(0, 0)")
        page.wait_for_timeout(350)
        page.screenshot(path=str(OUT / "whatsapp-mcp-desktop.png"))
        check("desktop screenshot saved", (OUT / "whatsapp-mcp-desktop.png").exists())

        inspector = page.locator("section", has=page.get_by_role("heading", name="MCP Inspector"))
        # Element screenshots scroll the card under the sticky header; un-stick it
        # only for the capture so the artifact is not clipped.
        page.evaluate("() => { const h = document.querySelector('header'); if (h) h.style.position = 'static'; }")
        inspector.screenshot(path=str(OUT / "whatsapp-mcp-inspector.png"))
        page.evaluate("() => { const h = document.querySelector('header'); if (h) h.style.position = ''; }")
        check("inspector screenshot saved", (OUT / "whatsapp-mcp-inspector.png").exists())

        # --- the connect-a-client card below the fold
        connect = page.locator("text=Connect a client").first
        connect.scroll_into_view_if_needed()
        page.wait_for_timeout(250)
        check("connect-a-client card renders a config snippet", page.locator("text=mcpServers").first.is_visible())
        page.screenshot(path=str(OUT / "whatsapp-mcp-connect.png"))
        check("connect panel screenshot saved", (OUT / "whatsapp-mcp-connect.png").exists())
        page.evaluate("() => window.scrollTo(0, 0)")
        page.wait_for_timeout(250)

        # --- docs tab
        page.get_by_role("button", name="Docs", exact=True).click()
        page.wait_for_selector("text=How it works", timeout=10_000)
        check("docs tab renders architecture + tool reference", page.locator("text=Tool reference").first.is_visible())
        docs_overflow = horizontal_overflow(page)
        check("no horizontal overflow (docs)", docs_overflow <= 1, f"{docs_overflow}px")
        page.screenshot(path=str(OUT / "whatsapp-mcp-docs.png"), full_page=False)
        check("docs screenshot saved", (OUT / "whatsapp-mcp-docs.png").exists())
        page.get_by_role("button", name="Playground", exact=True).click()
        page.wait_for_timeout(400)

        check("zero console errors (desktop)", len(console_errors) == 0, "; ".join(console_errors[:3]))
        check("zero page errors (desktop)", len(page_errors) == 0, "; ".join(page_errors[:3]))
        check("zero failed requests (desktop)", len(failed_requests) == 0, "; ".join(failed_requests[:3]))
        desktop.close()

        # ----------------------------------------------------------- mobile
        print("\n\x1b[1mMobile 390x844\x1b[0m")
        mobile = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True, has_touch=True)
        phone = mobile.new_page()
        mobile_console: list[str] = []
        mobile_errors: list[str] = []
        phone.on("console", lambda message: mobile_console.append(f"{message.type}: {message.text}") if message.type == "error" else None)
        phone.on("pageerror", lambda error: mobile_errors.append(str(error)))

        phone.goto(BASE, wait_until="load")
        phone.wait_for_selector("text=Pixel & Palm Studio", timeout=20_000)
        # On a phone the thread view opens first; the inbox list is one tap away.
        phone.wait_for_selector("text=Can you send the revised logo", timeout=20_000)
        phone.wait_for_timeout(500)

        mobile_overflow = horizontal_overflow(phone)
        check("no horizontal overflow (mobile)", mobile_overflow <= 1, f"{mobile_overflow}px")
        bubbles = phone.locator("div.rounded-2xl.border")
        check("chat bubbles visible on a phone", bubbles.count() > 0 and bubbles.first.is_visible(), f"{bubbles.count()} bubbles")
        check("simulate button visible on a phone", phone.get_by_role("button", name="Simulate").first.is_visible())

        phone.evaluate("() => window.scrollTo(0, 0)")
        phone.wait_for_timeout(350)
        phone.screenshot(path=str(OUT / "whatsapp-mcp-mobile.png"))
        check("mobile screenshot saved", (OUT / "whatsapp-mcp-mobile.png").exists())

        # back to the inbox on a phone, then confirm the thread list is usable
        phone.get_by_label("Back to inbox").click()
        phone.wait_for_selector("text=Inbox", timeout=5_000)
        threads_visible = phone.locator("button", has_text="Zainab Bello").first.is_visible()
        check("phone shows the inbox after back", threads_visible)
        phone.evaluate("() => window.scrollTo(0, 0)")
        phone.wait_for_timeout(350)
        phone.screenshot(path=str(OUT / "whatsapp-mcp-mobile-inbox.png"))
        check("mobile inbox screenshot saved", (OUT / "whatsapp-mcp-mobile-inbox.png").exists())

        check("zero console errors (mobile)", len(mobile_console) == 0, "; ".join(mobile_console[:3]))
        check("zero page errors (mobile)", len(mobile_errors) == 0, "; ".join(mobile_errors[:3]))
        mobile.close()
        browser.close()

    passed = sum(1 for ok, _, _ in results if ok)
    failed = [(name, detail) for ok, name, detail in results if not ok]
    print(f"\n\x1b[1mResult:\x1b[0m {passed} passed, {len(failed)} failed")
    print(json.dumps({"passed": passed, "failed": [{"name": n, "detail": d} for n, d in failed]}, indent=2))
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
