import asyncio
import base64
import hashlib
import json
import random
import re
import secrets
import ssl
import string
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from camoufox.async_api import AsyncCamoufox
from colorama import Fore, Style, init
from fake_useragent import UserAgent

init(autoreset=True)

# ================= CONFIGURATION =================
NEW_MAIL_API_BASE = "https://private-inbox-worker.abogoboga.workers.dev"
XAI_SEND_CODE_URL = "https://console.x.ai/api/auth/send-verification-code"
XAI_VERIFY_URL = "https://console.x.ai/api/auth/sign-up/verify-email"
XAI_CREATE_ACCOUNT_URL = "https://console.x.ai/api/auth/sign-up/create-account"
TARGET_DOMAIN = "inbox.octdev.biz.id"
TURNSTILE_SITEKEY = "0x4AAAAAAAhr9JGVDZbrZOo0"
CODE_PATTERN = re.compile(r"SpaceXAI confirmation code:\s*([A-Z0-9\-]+)")
SUCCESS_FILE = Path("sukses.txt")

LITELLM_DIR = Path.home() / ".config" / "litellm-grok"
LITELLM_TOKENS_FILE = LITELLM_DIR / "tokens.json"
LITELLM_CONFIG_FILE = LITELLM_DIR / "config.yaml"
LITELLM_MASTER_KEY = "sk-2c6ac010f4d84eeb"
LITELLM_PORT = 31337
GROK_BASE_URL = "https://cli-chat-proxy.grok.com/v1"
GROK_EXTRA_HEADERS = {
    "User-Agent": "grok-shell/0.2.99 (linux; x86_64)",
    "x-grok-client-identifier": "grok-shell",
    "x-grok-client-version": "0.2.99",
}


def _get_ua():
    try:
        return UserAgent().random
    except Exception:
        return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"


def generate_random_identity():
    vowels = "aeiou"
    consonants = "bcdfghjklmnpqrstvwxyz"

    def _gen_name(min_len=4, max_len=7):
        length = random.randint(min_len, max_len)
        name = [random.choice(string.ascii_uppercase)]
        for i in range(1, length):
            if name[-1].lower() in vowels:
                name.append(random.choice(consonants))
            else:
                name.append(random.choice(vowels))
        return "".join(name)

    given_name = _gen_name()
    family_name = _gen_name(min_len=5, max_len=8)

    chars = string.ascii_letters + string.digits + "!@#$%^&*"
    while True:
        pwd = "".join(secrets.choice(chars) for _ in range(14))
        if (
            any(c.isupper() for c in pwd)
            and any(c.islower() for c in pwd)
            and any(c.isdigit() for c in pwd)
            and any(c in "!@#$%^&*" for c in pwd)
        ):
            break

    return given_name, family_name, pwd


def save_success(email, password, access_token="", refresh_token="", expires_at=""):
    line = f"{email}|{password}|{access_token}|{refresh_token}|{expires_at}\n"
    with open(SUCCESS_FILE, "a", encoding="utf-8") as f:
        f.write(line)


def print_banner():
    banner = f"""
{Fore.CYAN}auto create grok{Style.RESET_ALL}
{Fore.WHITE}----------------------------------{Style.RESET_ALL}
{Fore.BLUE}thks to setyaw{Style.RESET_ALL}
{Fore.WHITE}----------------------------------{Style.RESET_ALL}
"""
    print(banner)


# ================= OAUTH PKCE HELPERS =================
def generate_pkce_pair():
    raw = secrets.token_bytes(96)
    verifier = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


def extract_code_from_url(url):
    try:
        from urllib.parse import parse_qs, urlparse

        parsed = urlparse(url)
        if "/callback" in (parsed.path or "") or "code=" in url:
            params = parse_qs(parsed.query)
            vals = params.get("code")
            return vals[0] if vals else None
    except:
        pass
    return None


def refresh_oauth_token(refresh_token):
    form = urllib.parse.urlencode(
        {
            "grant_type": "refresh_token",
            "client_id": "b1a00492-073a-47ea-816f-4c329264a828",
            "refresh_token": refresh_token,
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        "https://auth.x.ai/oauth2/token",
        data=form,
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception as e:
        return None


# ================= EMAIL HANDLER =================
def create_temp_email(domain=TARGET_DOMAIN):
    if "octdev.biz.id" in domain:
        random_str = "".join(
            random.choices(string.ascii_lowercase + string.digits, k=10)
        )
        return {"email": f"{random_str}@{domain}"}

    endpoint = f"{MAIL_API_BASE}/api/new"
    payload = json.dumps({"domain": domain}).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=payload,
        method="POST",
        headers={
            "Accept": "application/json",
            "Content-Type": "application/json",
            "User-Agent": _get_ua(),
        },
    )
    try:
        with urllib.request.urlopen(
            req, context=ssl.create_default_context(), timeout=10
        ) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None


def check_inbox(email_address):
    if "octdev.biz.id" in email_address:
        url = f"{NEW_MAIL_API_BASE}/api/inbox/{urllib.parse.quote(email_address)}"
        headers = {
            "Accept": "application/json",
            "User-Agent": _get_ua(),
            "X-Turnstile-Token": "1x00000000000000000000AA",
        }
    else:
        url = f"{MAIL_API_BASE}/api/inbox/{email_address}"
        headers = {"Accept": "application/json", "User-Agent": _get_ua()}

    req = urllib.request.Request(
        url,
        method="GET",
        headers=headers,
    )
    try:
        with urllib.request.urlopen(
            req, context=ssl.create_default_context(), timeout=10
        ) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None


def extract_code(inbox_data):
    if not inbox_data or not isinstance(inbox_data, dict):
        return None
    emails = inbox_data.get("emails", []) or inbox_data.get("messages", [])
    for email in emails:
        for field in ("subject", "preview"):
            match = CODE_PATTERN.search(email.get(field, ""))
            if match:
                return match.group(1)
    return None


# ================= BROWSER API HELPER =================
async def xai_api_call(page, url, payload_dict):
    response = await page.evaluate(
        """
        async ([url, payload]) => {
            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                body: JSON.stringify(payload)
            });
            const status = res.status;
            let body = null;
            try { body = await res.json(); } catch(e) { body = await res.text(); }
            return { status, body };
        }
    """,
        [url, payload_dict],
    )
    return response


# ================= TURNSTILE SOLVER =================
async def solve_turnstile(
    page, sitekey: str, url: str, timeout: int = 25
) -> str | None:
    if not url.endswith("/"):
        url += "/"
    html = f"""<!DOCTYPE html><html><head><meta charset="UTF-8">
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async></script>
<style>body{{margin:0;height:100vh;display:flex;justify-content:center;align-items:center;background:#1a1a1a}}</style>
</head><body><div class="cf-turnstile" data-sitekey="{sitekey}"></div></body></html>"""

    route_url = f"{url}__turnstile_solver__"

    async def handle_route(route):
        await route.fulfill(status=200, content_type="text/html", body=html)

    await page.route(route_url, handle_route)
    try:
        await page.goto(route_url, wait_until="domcontentloaded")
        await page.wait_for_selector(".cf-turnstile", timeout=8000)
    except Exception:
        return None

    start = time.time()
    for _ in range(30):
        try:
            await page.locator(".cf-turnstile").click(timeout=500, force=True)
        except Exception:
            pass
        token = await page.evaluate("""() => {
            const el = document.querySelector('input[name="cf-turnstile-response"]');
            return el && el.value.length > 30 ? el.value : null;
        }""")
        if token:
            elapsed = time.time() - start
            print(
                f"{header} {Fore.GREEN}[OK] Turnstile solved in {elapsed:.1f}s{Style.RESET_ALL}"
            )
            return token
        await asyncio.sleep(0.4)
    return None


# ================= LITELLM SYNC HANDLER =================
def sync_to_litellm(
    email, access_token, refresh_token, expires_at, skip_if_exists=False
):
    LITELLM_DIR.mkdir(parents=True, exist_ok=True)

    tokens = []
    if LITELLM_TOKENS_FILE.is_file():
        try:
            with open(LITELLM_TOKENS_FILE, "r", encoding="utf-8") as f:
                tokens = json.load(f)
        except Exception:
            tokens = []

    existing = None
    for entry in tokens:
        if entry.get("email") == email:
            existing = entry
            break

    if existing and skip_if_exists:
        print(
            f"  {Fore.YELLOW}[SKIP] Account {email} already in LiteLLM tokens.{Style.RESET_ALL}"
        )
        return True

    if existing:
        existing["accessToken"] = access_token
        existing["refreshToken"] = refresh_token
        existing["expiresAt"] = expires_at
    else:
        tokens.append(
            {
                "email": email,
                "accessToken": access_token,
                "refreshToken": refresh_token,
                "expiresAt": expires_at,
            }
        )

    with open(LITELLM_TOKENS_FILE, "w", encoding="utf-8") as f:
        json.dump(tokens, f, indent=2)

    config_yaml = generate_litellm_config(tokens)
    with open(LITELLM_CONFIG_FILE, "w", encoding="utf-8") as f:
        f.write(config_yaml)

    return True


# ================= MENU FUNCTIONS =================
async def register_one_account(index, total, target="litellm"):
    global header
    header = f"{Fore.CYAN}[{index}/{total}]{Style.RESET_ALL}"
    acc_start = time.time()

    given_name, family_name, password = generate_random_identity()
    print(f"{header} Identity: {given_name} {family_name}")

    print(f"{header} {Fore.YELLOW}[*] Creating temporary email...{Style.RESET_ALL}")
    mail_result = create_temp_email()
    if not mail_result or "email" not in mail_result:
        print(f"{header} {Fore.RED}[!] Failed to create email.{Style.RESET_ALL}")
        return False, time.time() - acc_start
    temp_email = mail_result["email"]
    print(f"{header} {Fore.GREEN}[OK] Email: {temp_email}{Style.RESET_ALL}")

    async with AsyncCamoufox(
        headless=True,
        disable_coop=True,
        i_know_what_im_doing=True,
        humanize=False,
        os="windows",
        config={"forceScopeAccess": True},
    ) as browser:
        page = await browser.new_page()

        print(
            f"{header} {Fore.YELLOW}[*] Initializing x.ai session...{Style.RESET_ALL}"
        )
        await page.goto(
            "https://console.x.ai/", wait_until="domcontentloaded", timeout=60000
        )
        await asyncio.sleep(2)

        print(
            f"{header} {Fore.YELLOW}[*] Sending verification code...{Style.RESET_ALL}"
        )
        send_res = await xai_api_call(page, XAI_SEND_CODE_URL, {"email": temp_email})
        if not send_res or send_res.get("status") != 200:
            print(f"{header} {Fore.RED}[!] Failed to send code.{Style.RESET_ALL}")
            return False, time.time() - acc_start
        print(f"{header} {Fore.GREEN}[OK] Code sent{Style.RESET_ALL}")

        print(
            f"{header} {Fore.YELLOW}[*] Waiting for verification code...{Style.RESET_ALL}"
        )
        code, elapsed, max_wait = None, 0, 60
        while elapsed < max_wait:
            await asyncio.sleep(3)
            elapsed += 3
            print(f"  {Fore.BLUE}[{elapsed}s]{Style.RESET_ALL} Checking inbox...")
            code = extract_code(check_inbox(temp_email))
            if code:
                print(f"{header} {Fore.GREEN}[OK] Code found: {code}{Style.RESET_ALL}")
                break
        if not code:
            print(f"{header} {Fore.RED}[!] Timeout.{Style.RESET_ALL}")
            return False, time.time() - acc_start

        print(f"{header} {Fore.YELLOW}[*] Verifying email...{Style.RESET_ALL}")
        verify_res = await xai_api_call(
            page, XAI_VERIFY_URL, {"email": temp_email, "code": code}
        )
        if verify_res.get("status") != 200:
            print(f"{header} {Fore.RED}[!] Verification failed.{Style.RESET_ALL}")
            return False, time.time() - acc_start

        print(
            f"{header} {Fore.YELLOW}[*] Solving Turnstile challenge...{Style.RESET_ALL}"
        )
        turnstile_token = await solve_turnstile(
            page, TURNSTILE_SITEKEY, "https://console.x.ai/login?mode=sign-up"
        )
        if not turnstile_token:
            return False, time.time() - acc_start

        print(f"{header} {Fore.YELLOW}[*] Creating account...{Style.RESET_ALL}")
        create_payload = {
            "email": temp_email,
            "password": password,
            "givenName": given_name,
            "familyName": family_name,
            "emailValidationCode": code,
            "turnstileToken": turnstile_token,
        }
        create_res = await xai_api_call(page, XAI_CREATE_ACCOUNT_URL, create_payload)
        is_success = create_res.get("status") == 200
        duration = time.time() - acc_start

        if is_success:
            print(f"{header} {Fore.GREEN}Account Created Successfully{Style.RESET_ALL}")

            print(f"{header} {Fore.YELLOW}[*] Executing OAuth PKCE...{Style.RESET_ALL}")
            verifier, challenge = generate_pkce_pair()
            state, nonce = secrets.token_urlsafe(24), secrets.token_hex(16)

            params = {
                "response_type": "code",
                "client_id": "b1a00492-073a-47ea-816f-4c329264a828",
                "redirect_uri": "http://127.0.0.1:56121/callback",
                "scope": "openid profile email offline_access grok-cli:access api:access conversations:read conversations:write",
                "code_challenge": challenge,
                "code_challenge_method": "S256",
                "state": state,
                "nonce": nonce,
                "plan": "generic",
                "referrer": "cli-proxy-api",
            }
            auth_url = (
                f"https://auth.x.ai/oauth2/authorize?{urllib.parse.urlencode(params)}"
            )
            auth_code = {"code": None}

            async def _handle_route(route):
                req_url = route.request.url
                if "/callback" in req_url and (
                    "127.0.0.1" in req_url or "localhost" in req_url
                ):
                    c = extract_code_from_url(req_url)
                    if c:
                        auth_code["code"] = c
                    try:
                        await route.abort()
                    except:
                        pass
                    return
                try:
                    await route.continue_()
                except:
                    pass

            await page.route("**/*", _handle_route)
            try:
                await page.goto(auth_url, wait_until="domcontentloaded", timeout=45000)
            except:
                pass

            for _ in range(15):
                if auth_code.get("code"):
                    break
                try:
                    allow_btn = page.locator(
                        'button:has-text("Allow"), button:has-text("Authorize")'
                    ).first
                    if await allow_btn.count() > 0 and await allow_btn.is_visible():
                        await allow_btn.click()
                except:
                    pass
                try:
                    if await page.locator('input[type="password"]').count() > 0:
                        email_in = page.locator('input[type="email"]').first
                        if await email_in.count() > 0:
                            await email_in.fill(temp_email)
                        pw_in = page.locator('input[type="password"]').first
                        if await pw_in.count() > 0:
                            await pw_in.fill(password)
                        login_btn = page.locator(
                            'button:has-text("Log in"), button:has-text("Sign in")'
                        ).first
                        if await login_btn.count() > 0:
                            await login_btn.click()
                except:
                    pass
                await asyncio.sleep(1)

            try:
                await page.unroute("**/*")
            except:
                pass

            code = auth_code.get("code")
            access_token, refresh_token, expires_at = "", "", ""

            if code:
                print(
                    f"{header} {Fore.GREEN}[OK] OAuth Code captured. Fetching tokens...{Style.RESET_ALL}"
                )
                form = urllib.parse.urlencode(
                    {
                        "grant_type": "authorization_code",
                        "client_id": "b1a00492-073a-47ea-816f-4c329264a828",
                        "code": code,
                        "redirect_uri": "http://127.0.0.1:56121/callback",
                        "code_verifier": verifier,
                    }
                ).encode("utf-8")

                req = urllib.request.Request(
                    "https://auth.x.ai/oauth2/token",
                    data=form,
                    headers={"Content-Type": "application/x-www-form-urlencoded"},
                    method="POST",
                )
                try:
                    with urllib.request.urlopen(req, timeout=15) as resp:
                        token_res = json.loads(resp.read().decode("utf-8"))
                        access_token = token_res.get("access_token", "")
                        refresh_token = token_res.get("refresh_token", "")
                        expires_in = int(token_res.get("expires_in", 21600))
                        expires_at = (
                            datetime.fromtimestamp(
                                time.time() + expires_in, timezone.utc
                            )
                            .isoformat()
                            .replace("+00:00", "Z")
                        )
                except Exception as e:
                    print(
                        f"{header} {Fore.RED}[!] Token exchange error: {e}{Style.RESET_ALL}"
                    )

            save_success(temp_email, password, access_token, refresh_token, expires_at)

            if access_token:
                if sync_to_litellm(
                    temp_email,
                    access_token,
                    refresh_token,
                    expires_at,
                    skip_if_exists=False,
                ):
                    print(
                        f"{header} {Fore.GREEN}[OK] Successfully Synced to LiteLLM!{Style.RESET_ALL}"
                    )
                else:
                    print(
                        f"{header} {Fore.RED}[!] Failed injecting to LiteLLM.{Style.RESET_ALL}"
                    )
            else:
                print(
                    f"{header} {Fore.RED}[!] No 'access_token' found. Skipping DB sync.{Style.RESET_ALL}"
                )
        else:
            print(f"{header} {Fore.RED}Account Creation Failed.{Style.RESET_ALL}")

        print(f"{header} {Fore.WHITE}Time elapsed: {duration:.1f}s{Style.RESET_ALL}")
        return is_success, duration


def run_menu_1():
    print(
        f"\n{Fore.CYAN}>> Refresh tokens + regenerate LiteLLM config{Style.RESET_ALL}"
    )

    tokens_file = LITELLM_TOKENS_FILE
    if not tokens_file.is_file():
        print(
            f"  {Fore.RED}[!] {tokens_file} not found. Run menu 5 first.{Style.RESET_ALL}"
        )
        return

    try:
        with open(tokens_file, "r", encoding="utf-8") as f:
            tokens = json.load(f)
    except Exception as e:
        print(f"  {Fore.RED}[!] Error reading tokens.json: {e}{Style.RESET_ALL}")
        return

    if not tokens:
        print(
            f"  {Fore.RED}[!] tokens.json is empty. Nothing to refresh.{Style.RESET_ALL}"
        )
        return

    total = len(tokens)
    print(f"  {Fore.YELLOW}[*] {total} accounts to refresh...\n{Style.RESET_ALL}")

    updated = []
    success = 0
    failed = 0

    for i, entry in enumerate(tokens, 1):
        email = entry.get("email", "?")
        ref_token = entry.get("refreshToken")
        if not ref_token:
            print(f"  [{i}/{total}] SKIP {email} (no refresh token)")
            updated.append(entry)
            continue

        new_tok = refresh_oauth_token(ref_token)
        if new_tok:
            entry["accessToken"] = new_tok.get(
                "access_token", entry.get("accessToken", "")
            )
            entry["refreshToken"] = new_tok.get("refresh_token", ref_token)
            exp_in = new_tok.get("expires_in", 21600)
            entry["expiresAt"] = (
                datetime.fromtimestamp(time.time() + exp_in, timezone.utc)
                .isoformat()
                .replace("+00:00", "Z")
            )
            success += 1
            print(f"  [{i}/{total}] {Fore.GREEN}OK  {email}{Style.RESET_ALL}")
        else:
            failed += 1
            print(f"  [{i}/{total}] {Fore.RED}FAIL{Style.RESET_ALL} {email}")

        updated.append(entry)

    with open(tokens_file, "w", encoding="utf-8") as f:
        json.dump(updated, f, indent=2)

    print(
        f"\n  {Fore.CYAN}Refresh: {success} OK, {failed} FAIL out of {total}{Style.RESET_ALL}"
    )

    config_yaml = generate_litellm_config(updated)
    with open(LITELLM_CONFIG_FILE, "w", encoding="utf-8") as f:
        f.write(config_yaml)
    print(f"  {Fore.GREEN}Config regenerated: {LITELLM_CONFIG_FILE}{Style.RESET_ALL}")
    print(f"  {Fore.YELLOW}Restart LiteLLM to apply new tokens.{Style.RESET_ALL}")
    print(
        f"  {Fore.CYAN}  uvx --from 'litellm[proxy]' litellm --config {LITELLM_CONFIG_FILE} --port {LITELLM_PORT}{Style.RESET_ALL}\n"
    )


async def run_menu_2():
    while True:
        raw = input(
            f"{Fore.CYAN}Berapa akun yang ingin dibuat? {Style.RESET_ALL}"
        ).strip()
        if raw.isdigit() and int(raw) > 0:
            count = int(raw)
            break
        print(f"{Fore.RED}Masukkan angka positif!{Style.RESET_ALL}")

    print(
        f"\n{Fore.CYAN}>> Starting creation of {count} account(s) -> LiteLLM...{Style.RESET_ALL}\n"
    )
    success_count = 0
    durations = []

    for i in range(1, count + 1):
        ok, dur = await register_one_account(i, count, target="litellm")
        durations.append(dur)
        if ok:
            success_count += 1
        print()

    total_time = sum(durations)
    print(f"\n{Fore.CYAN}{'=' * 50}")
    print(
        f"  {Fore.WHITE}COMPLETED! Success: {Fore.GREEN}{success_count}{Fore.WHITE}/{count}"
    )
    print(f"  {Fore.WHITE}Total time  : {total_time:.1f}s")
    print(f"  {Fore.WHITE}Output file : {Fore.YELLOW}{SUCCESS_FILE}")
    print(f"  {Fore.WHITE}LiteLLM     : {Fore.YELLOW}{LITELLM_CONFIG_FILE}")
    print(f"{Fore.CYAN}{'=' * 50}")
    print(f"  {Fore.YELLOW}Restart LiteLLM to apply new accounts.{Style.RESET_ALL}")
    print(
        f"  {Fore.CYAN}  uvx --from 'litellm[proxy]' litellm --config {LITELLM_CONFIG_FILE} --port {LITELLM_PORT}{Style.RESET_ALL}"
    )
    print(f"{Fore.CYAN}{'=' * 50}{Style.RESET_ALL}\n")


def generate_litellm_config(tokens):
    lines = ["model_list:"]
    for t in tokens:
        for model_name in ("grok-4.6", "grok-4.6-high"):
            lines.append(f"  - model_name: {model_name}")
            lines.append("    litellm_params:")
            upstream = "grok-4.6" if model_name == "grok-4.6-high" else model_name
            lines.append(f"      model: openai/{upstream}")
            lines.append(f"      api_base: {GROK_BASE_URL}")
            lines.append(f"      api_key: {t['accessToken']}")
            lines.append("      request_timeout: 15")
            lines.append("      extra_headers:")
            for k, v in GROK_EXTRA_HEADERS.items():
                lines.append(f'        {k}: "{v}"')
            lines.append("")
    lines.append("litellm_settings:")
    lines.append("  request_timeout: 15")
    lines.append("  num_retries: 2")
    lines.append("  drop_params: true")
    lines.append("")
    lines.append("router_settings:")
    lines.append("  routing_strategy: simple-shuffle")
    lines.append("  timeout: 15")
    lines.append("  num_retries: 2")
    lines.append("  allowed_fails: 3")
    lines.append("")
    lines.append("general_settings:")
    lines.append(f"  master_key: {LITELLM_MASTER_KEY}")
    lines.append("")
    return "\n".join(lines)


# ================= MAIN MENU =================
async def main():
    while True:
        print_banner()
        print(f" {Fore.GREEN}1. Refresh Tokens + Regenerate Config{Style.RESET_ALL}")
        print(f" {Fore.BLUE}2. Create Account -> Token -> LiteLLM{Style.RESET_ALL}")
        print(f" {Fore.RED}0. Exit{Style.RESET_ALL}")

        choice = input(f"\n{Fore.CYAN}Pilih Menu (0/1/2): {Style.RESET_ALL}").strip()

        if choice == "1":
            run_menu_1()
        elif choice == "2":
            await run_menu_2()
        elif choice == "0":
            print(f"{Fore.GREEN}Terima kasih! Exiting...{Style.RESET_ALL}")
            break
        else:
            print(f"{Fore.RED}Pilihan tidak valid!{Style.RESET_ALL}\n")


if __name__ == "__main__":
    asyncio.run(main())
